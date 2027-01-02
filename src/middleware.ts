import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { qaBffAccess } from "@/domain/mp/qa-entry";
import { isMiniProgramBffPath } from "@/domain/mp/access";
import { loginInviteDestination, safeLoginDestination } from "@/lib/login-flow";
import { loggedInLoginDestination } from "@/lib/tablet-login-next";
import { isTabletPwaShellAsset } from "@/lib/tablet-pwa-policy";
import {
  getSupabasePublishableKey,
  getSupabaseUrl,
  isSupabaseConfigured,
  productionRequiresAuth,
} from "@/lib/supabase/env";

const PUBLIC_PATHS = [
  "/welcome",
  "/login",
  "/invite",
  "/auth/callback",
  "/auth/confirm",
  "/auth/verify",
  "/api/billing/sandbox/webhook",
  "/auth/logout",
];

function isPublicPath(pathname: string) {
  return pathname === "/pricing" || pathname === "/api/identity" || PUBLIC_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

function applyMpCors(response: NextResponse): NextResponse {
  response.headers.set("Access-Control-Allow-Origin", "*");
  response.headers.set("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
  response.headers.set(
    "Access-Control-Allow-Headers",
    "Authorization, Content-Type, Idempotency-Key, X-MP-QA-Entry-Key",
  );
  response.headers.set("Access-Control-Max-Age", "600");
  return response;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Stripe validates the signed raw request in its Node route. Never redirect it to login.
  if (pathname === "/api/webhooks/stripe" && request.method === "POST") return NextResponse.next();

  // 小程序只走自有会话，不走工作室成员登录。
  if (isMiniProgramBffPath(pathname)) {
    if (request.method === "OPTIONS") {
      return applyMpCors(new NextResponse(null, { status: 204 }));
    }
    const access = qaBffAccess({
      MP_QA_PUBLIC_READ_KEY: process.env.MP_QA_PUBLIC_READ_KEY,
      MP_QA_ENTRY_KEY: process.env.MP_QA_ENTRY_KEY,
    }, request.headers.get("x-mp-qa-entry-key"));
    if (access !== "allowed") {
      const unavailable = access === "unavailable";
      return applyMpCors(NextResponse.json(
        { ok: false, error: { code: unavailable ? "QA_ENTRY_UNAVAILABLE" : "QA_ENTRY_REQUIRED",
          message: unavailable ? "联调入口尚未配置" : "请使用授权联调入口" } },
        { status: unavailable ? 503 : 401, headers: { "Cache-Control": "no-store" } },
      ));
    }
    const requestHeaders = new Headers(request.headers);
    requestHeaders.delete("x-mp-qa-entry-key");
    requestHeaders.set("x-pathname", pathname);
    return applyMpCors(
      NextResponse.next({
        request: { headers: requestHeaders },
      }),
    );
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", pathname);

  // 壳脚本和清单不含身份。不能被登录页的 HTML 替换，否则 Service Worker 会装错。
  if (isTabletPwaShellAsset(pathname)) {
    return NextResponse.next({
      request: { headers: requestHeaders },
    });
  }

  if (!isSupabaseConfigured()) {
    if (productionRequiresAuth() && !isPublicPath(pathname)) {
      return NextResponse.json(
        { ok: false, error: { code: "AUTH_UNAVAILABLE", message: "认证服务尚未配置。" } },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.next({
      request: { headers: requestHeaders },
    });
  }

  function nextResponse() {
    const next = NextResponse.next({ request: { headers: requestHeaders } });
    if (pathname === "/login" || pathname.startsWith("/invite/") || pathname.startsWith("/auth/")) {
      // The verification form needs a real Origin. Never include query tokens in Referer.
      next.headers.set("Referrer-Policy", pathname === "/auth/verify" ? "origin" : "no-referrer");
      next.headers.set("Cache-Control", "private, no-store");
    }
    return next;
  }

  // Confirmation pages have no private data. The confirmation action checks
  // the supplied proof, while /api/identity authenticates in its route handler.
  // Avoid a second Auth round trip or refreshing the previous user's session.
  if (pathname === "/auth/confirm" || pathname === "/auth/verify" || pathname === "/api/identity") {
    return nextResponse();
  }

  let response = nextResponse();

  const supabase = createServerClient(
    getSupabaseUrl()!,
    getSupabasePublishableKey()!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          requestHeaders.set("cookie", request.headers.get("cookie") ?? "");
          response = nextResponse();
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  function redirectWithSession(url: URL) {
    const redirect = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    redirect.headers.set("Referrer-Policy", "no-referrer");
    redirect.headers.set("Cache-Control", "private, no-store");
    return redirect;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));

  if (!user && !isPublicPath(pathname) && !pathname.startsWith("/_next")) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        {
          ok: false,
          error: { code: "UNAUTHENTICATED", message: "请先登录后再访问业务数据" },
        },
        { status: 401 },
      );
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", safeLoginDestination(pathname + request.nextUrl.search));
    return redirectWithSession(url);
  }

  if (user && pathname === "/login") {
    const invite = loginInviteDestination(
      request.nextUrl.searchParams.get("invite"),
      request.nextUrl.searchParams.get("next") ?? undefined,
    );
    if (invite) return redirectWithSession(new URL(invite, request.url));
    const destination = loggedInLoginDestination(request.nextUrl.searchParams.get("next"));
    const url = request.nextUrl.clone();
    url.pathname = destination.pathname;
    url.search = destination.search;
    return redirectWithSession(url);
  }

  return response;
}

export const config = {
  matcher: [
    "/api/:path*",
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

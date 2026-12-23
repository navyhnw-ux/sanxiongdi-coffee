import { isSameOriginMutation } from "@/lib/same-origin";
import { clearActiveStudioCookie } from "@/lib/active-studio-context";
import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function POST(request: NextRequest) {
  if (!isSameOriginMutation(request)) return new NextResponse("无法确认请求来源，请返回原页面并刷新后重试。", { status: 403 });
  const origin = request.headers.get("origin")!;
  const login = new URL("/login", origin);
  const type = request.headers.get("content-type") ?? "";
  if (type.startsWith("application/x-www-form-urlencoded")) {
    const form = await request.formData().catch(() => null);
    const invite = form?.get("invite");
    if (typeof invite === "string" && /^[A-Za-z0-9_-]{43}$/.test(invite)) {
      login.searchParams.set("invite", invite);
    }
  }
  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error && error.code !== "session_not_found" && error.name !== "AuthSessionMissingError") {
      return new NextResponse("暂时无法退出登录，请返回重试。", { status: 503 });
    }
  }
  await clearActiveStudioCookie();
  if (request.headers.get("accept") === "application/json") {
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  }
  return NextResponse.redirect(login, { status: 303, headers: { "Referrer-Policy": "no-referrer" } });
}

export async function GET(request: NextRequest) {
  return NextResponse.redirect(new URL("/login", request.url));
}

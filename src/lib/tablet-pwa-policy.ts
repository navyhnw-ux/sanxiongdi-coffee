/**
 * /tablet 专用 PWA 策略。
 * 颜色只用于平板壳层与 manifest。viewport / manifest 不能引用 CSS 变量。
 * 与 Web 工作台令牌分开：暖米白 #F7F5EF、森林绿 #173F35（Issue #18 comment 7475378739）。
 * 不改 globals.css。
 */

export const TABLET_THEME_COLOR = "#173F35";
export const TABLET_BACKGROUND_COLOR = "#F7F5EF";

export const TABLET_PWA_VERSION = "p1b-1";
export const TABLET_CACHE_PREFIX = "tablet-static-";
export const TABLET_CACHE_NAME = `${TABLET_CACHE_PREFIX}${TABLET_PWA_VERSION}`;

export const TABLET_SW_PATH = "/tablet/sw.js";
export const TABLET_SW_SCOPE = "/tablet/";
/**
 * 必须落在 scope `/tablet/` 内。
 * Next 默认把 `/tablet/` 308 到 `/tablet`，而脚本放在 `/tablet/sw.js` 时管不到不带斜杠的 `/tablet`。
 * 因此主屏幕启动 `/tablet/home`，`/tablet` 再转到这里。
 */
export const TABLET_START_URL = "/tablet/home";
export const TABLET_MANIFEST_PATH = "/tablet/manifest.webmanifest";

export const TABLET_ICON_192 = "/tablet/icons/icon-192.png";
export const TABLET_ICON_512 = "/tablet/icons/icon-512.png";
export const TABLET_APPLE_TOUCH_ICON = "/tablet/icons/apple-touch-icon.png";

export const TABLET_PRECACHE_PATHS = [
  TABLET_MANIFEST_PATH,
  TABLET_ICON_192,
  TABLET_ICON_512,
  TABLET_APPLE_TOUCH_ICON,
] as const;

export function isTabletPwaShellAsset(pathname: string): boolean {
  return pathname === TABLET_SW_PATH || pathname === TABLET_MANIFEST_PATH;
}

export function isTabletPagePath(pathname: string): boolean {
  return pathname === "/tablet" || pathname.startsWith("/tablet/");
}

export type TabletFetchDecision = {
  action: "bypass" | "network-only" | "cache-first";
  offlineShell: boolean;
};

/**
 * 自包含：Service Worker 用 Function#toString 带走这份实现，
 * 因此判断只用参数和函数内部字面量，不读模块外的常量。
 */
export function classifyTabletFetch(input: {
  method: string;
  url: string;
  accept: string;
  rsc: boolean;
  destination: string;
}): TabletFetchDecision {
  const none = { action: "bypass" as const, offlineShell: false };
  if (input.method !== "GET" && input.method !== "HEAD") return none;

  let parsed: URL;
  try {
    parsed = new URL(input.url);
  } catch {
    return none;
  }

  const path = parsed.pathname;
  const host = parsed.hostname;
  if (
    host.endsWith("supabase.co") ||
    host.endsWith("supabase.in") ||
    host.includes("supabase")
  ) {
    return none;
  }

  if (
    path === "/api" ||
    path.startsWith("/api/") ||
    path === "/auth" ||
    path.startsWith("/auth/") ||
    path === "/login" ||
    path.startsWith("/login/")
  ) {
    return none;
  }

  if (
    input.rsc ||
    input.accept.includes("text/x-component") ||
    input.accept.includes("text/x-nextjs")
  ) {
    return none;
  }

  const params = parsed.searchParams;
  if (
    params.has("token") ||
    params.has("access_token") ||
    params.has("refresh_token") ||
    params.has("code")
  ) {
    return none;
  }

  if (path === "/tablet/sw.js") return none;

  const staticAsset =
    path === "/tablet/manifest.webmanifest" ||
    path.startsWith("/tablet/icons/") ||
    path.startsWith("/_next/static/");
  if (staticAsset) {
    return { action: "cache-first", offlineShell: false };
  }

  const tabletPage = path === "/tablet" || path.startsWith("/tablet/");
  if (!tabletPage) return none;

  const navigate =
    input.destination === "document" || input.accept.includes("text/html");
  return { action: "network-only", offlineShell: navigate };
}

export function mayStoreStaticResponse(pathname: string, contentType: string): boolean {
  const type = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (type.includes("html")) return false;
  if (pathname.startsWith("/api") || pathname.startsWith("/auth") || pathname.startsWith("/login")) {
    return false;
  }
  if (pathname === "/tablet/manifest.webmanifest") {
    return type === "" || type.includes("manifest") || type.includes("json");
  }
  if (pathname.startsWith("/tablet/icons/")) {
    return type === "" || type.startsWith("image/");
  }
  if (pathname.startsWith("/_next/static/")) {
    return (
      type === "" ||
      type.includes("javascript") ||
      type.includes("css") ||
      type.includes("font") ||
      type.includes("wasm")
    );
  }
  return false;
}

export function cachesToDelete(names: readonly string[], current: string): string[] {
  return names.filter((name) => name.startsWith("tablet-static-") && name !== current);
}

export function cachesToClear(names: readonly string[]): string[] {
  return names.filter((name) => name.startsWith("tablet-static-"));
}

export function buildTabletManifest() {
  return {
    id: TABLET_SW_SCOPE,
    name: "三兄弟咖啡 · iPad 工作台",
    short_name: "三兄弟咖啡",
    description: "烘焙与门店工作台。断网时不会把未确认的写入当成成功。",
    lang: "zh-CN",
    start_url: TABLET_START_URL,
    scope: TABLET_SW_SCOPE,
    display: "standalone" as const,
    background_color: TABLET_BACKGROUND_COLOR,
    theme_color: TABLET_THEME_COLOR,
    icons: [
      { src: TABLET_ICON_192, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: TABLET_ICON_512, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: TABLET_ICON_512, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

export function tabletOfflineShellHtml(): string {
  return `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>需要网络</title>
<body style="font-family: sans-serif; padding: 24px; background: #f8f7f1; color: #241e19">
<h1>需要网络</h1>
<p>需要网络。未确认的结算、出库和放行不会记成成功。</p>
<p>这里没有保存上一名用户的批次、曲线或库存。</p>
</body>
</html>`;
}

export function buildTabletServiceWorkerSource(): string {
  const runtime = `
const CACHE_NAME = ${JSON.stringify(TABLET_CACHE_NAME)};
const PRECACHE = ${JSON.stringify([...TABLET_PRECACHE_PATHS])};
const OFFLINE_HTML = ${JSON.stringify(tabletOfflineShellHtml())};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(cachesToDelete(keys, CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  const type = event.data && event.data.type;
  if (type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }
  if (type === "CLEAR_CACHES") {
    event.waitUntil(
      caches
        .keys()
        .then((keys) =>
          Promise.all(cachesToClear(keys).map((key) => caches.delete(key))),
        ),
    );
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const decision = classifyTabletFetch({
    method: request.method,
    url: request.url,
    accept: request.headers.get("accept") || "",
    rsc:
      request.headers.has("RSC") ||
      request.headers.has("Next-Router-State-Tree") ||
      request.headers.has("Next-Url"),
    destination: request.destination || "",
  });
  if (decision.action === "bypass") return;
  if (decision.action === "network-only") {
    event.respondWith(
      fetch(request).catch(() => {
        if (!decision.offlineShell) return Promise.reject(new Error("network"));
        return new Response(OFFLINE_HTML, {
          status: 503,
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
        });
      }),
    );
    return;
  }
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const hit = await cache.match(request);
      if (hit) return hit;
      const response = await fetch(request);
      const path = new URL(request.url).pathname;
      const contentType = response.headers.get("content-type") || "";
      if (response.ok && mayStoreStaticResponse(path, contentType)) {
        await cache.put(request, response.clone());
      }
      return response;
    }),
  );
});
`;

  return `${classifyTabletFetch.toString()}\n${mayStoreStaticResponse.toString()}\n${cachesToDelete.toString()}\n${cachesToClear.toString()}\n${runtime}`;
}

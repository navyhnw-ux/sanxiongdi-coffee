import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  TABLET_CACHE_NAME,
  TABLET_MANIFEST_PATH,
  TABLET_PWA_VERSION,
  TABLET_START_URL,
  TABLET_SW_PATH,
  TABLET_SW_SCOPE,
  TABLET_THEME_COLOR,
  buildTabletManifest,
  buildTabletServiceWorkerSource,
  cachesToClear,
  cachesToDelete,
  classifyTabletFetch,
  isTabletPagePath,
  isTabletPwaShellAsset,
  mayStoreStaticResponse,
} from "./tablet-pwa-policy";

const APP = "https://preview.local";

function decide(
  path: string,
  extra?: Partial<Parameters<typeof classifyTabletFetch>[0]>,
) {
  return classifyTabletFetch({
    method: "GET",
    url: path.startsWith("http") ? path : `${APP}${path}`,
    accept: "text/html",
    rsc: false,
    destination: "document",
    ...extra,
  });
}

describe("平板 PWA 范围", () => {
  it("manifest 的启动地址和 scope 都在 /tablet 下", () => {
    const manifest = buildTabletManifest();
    expect(manifest.start_url).toBe(TABLET_START_URL);
    expect(manifest.scope).toBe(TABLET_SW_SCOPE);
    expect(manifest.start_url.startsWith(manifest.scope)).toBe(true);
    expect(manifest.start_url).not.toBe("/");
    expect(manifest.scope).toBe("/tablet/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.theme_color).toBe(TABLET_THEME_COLOR);
    expect(manifest.icons.every((icon) => icon.src.startsWith("/tablet/icons/"))).toBe(true);
    expect(manifest.name).toContain("三兄弟咖啡");
    expect(manifest.name).toContain("iPad 工作台");
    expect(manifest.description).not.toContain("不能离线写入");
  });

  it("壳资源只有 sw 和 manifest，不是整个 /tablet", () => {
    expect(isTabletPwaShellAsset(TABLET_SW_PATH)).toBe(true);
    expect(isTabletPwaShellAsset(TABLET_MANIFEST_PATH)).toBe(true);
    expect(isTabletPwaShellAsset("/tablet")).toBe(false);
    expect(isTabletPwaShellAsset("/tablet/batches")).toBe(false);
    expect(isTabletPwaShellAsset("/")).toBe(false);
    expect(isTabletPagePath("/tablet")).toBe(true);
    expect(isTabletPagePath("/tablet/batches")).toBe(true);
    expect(isTabletPagePath("/tabletsomething")).toBe(false);
    expect(isTabletPagePath("/inventory")).toBe(false);
  });

  it("根布局不声明平板 manifest", () => {
    const root = readFileSync(resolve(process.cwd(), "src/app/layout.tsx"), "utf8");
    const tablet = readFileSync(resolve(process.cwd(), "src/app/tablet/layout.tsx"), "utf8");
    expect(root).not.toMatch(/manifest\.webmanifest/);
    expect(tablet).toMatch(/\/tablet\/manifest\.webmanifest/);
    expect(existsSync(resolve(process.cwd(), "src/app/manifest.ts"))).toBe(false);
    expect(existsSync(resolve(process.cwd(), "src/app/manifest.webmanifest"))).toBe(false);
  });
});

describe("Service Worker 不缓存身份和私有响应", () => {
  it("API、认证、Supabase、RSC 和其他 Web 路由直接放行", () => {
    expect(decide("/api/roast-batches").action).toBe("bypass");
    expect(decide("/api/studio/active").action).toBe("bypass");
    expect(decide("/api/studio/memberships").action).toBe("bypass");
    expect(decide("/auth/callback").action).toBe("bypass");
    expect(decide("/login").action).toBe("bypass");
    expect(decide("https://abc.supabase.co/auth/v1/token").action).toBe("bypass");
    expect(decide("/inventory").action).toBe("bypass");
    expect(decide("/").action).toBe("bypass");
    expect(decide("/tabletsomething").action).toBe("bypass");
    expect(decide("/tablet/batches", { rsc: true }).action).toBe("bypass");
    expect(
      decide("/tablet/batches", { accept: "text/x-component", destination: "" }).action,
    ).toBe("bypass");
    expect(decide("/tablet/batches?token=secret").action).toBe("bypass");
    expect(decide("/tablet/sw.js", { destination: "" }).action).toBe("bypass");
    expect(decide("/tablet/batches", { method: "POST", destination: "" }).action).toBe("bypass");
  });

  it("只对图标、清单和带哈希的静态资源走缓存", () => {
    expect(decide("/tablet/icons/icon-192.png", { destination: "image", accept: "image/png" }).action).toBe(
      "cache-first",
    );
    expect(decide("/tablet/manifest.webmanifest", { destination: "", accept: "*/*" }).action).toBe(
      "cache-first",
    );
    expect(decide("/_next/static/chunks/app.js", { destination: "script", accept: "*/*" }).action).toBe(
      "cache-first",
    );
    expect(decide("/tablet/batches").action).toBe("network-only");
    expect(decide("/tablet").offlineShell).toBe(true);
    expect(decide("/_next/image", { destination: "image", accept: "image/png" }).action).toBe("bypass");
  });

  it("即使路径被误判，HTML 和 JSON 业务响应也不能写入缓存", () => {
    expect(mayStoreStaticResponse("/api/roast-batches", "application/json")).toBe(false);
    expect(mayStoreStaticResponse("/auth/callback", "application/json")).toBe(false);
    expect(mayStoreStaticResponse("/tablet/batches", "text/html; charset=utf-8")).toBe(false);
    expect(mayStoreStaticResponse("/tablet/icons/icon-192.png", "image/png")).toBe(true);
    expect(mayStoreStaticResponse("/tablet/manifest.webmanifest", "application/manifest+json")).toBe(
      true,
    );
    expect(mayStoreStaticResponse("/_next/static/chunks/a.js", "application/javascript")).toBe(true);
    expect(mayStoreStaticResponse("/_next/data/build/tablet.json", "application/json")).toBe(false);
  });
});

describe("壳版本、回退和清缓存", () => {
  it("激活时删掉其他 tablet-static 缓存，保留当前版本", () => {
    const names = [
      TABLET_CACHE_NAME,
      "tablet-static-p1b-0",
      "tablet-static-rollback",
      "next-data",
    ];
    expect(cachesToDelete(names, TABLET_CACHE_NAME)).toEqual([
      "tablet-static-p1b-0",
      "tablet-static-rollback",
    ]);
    expect(cachesToDelete(names, "tablet-static-p1b-0")).toContain(TABLET_CACHE_NAME);
    expect(cachesToDelete(names, "tablet-static-p1b-0")).not.toContain("tablet-static-p1b-0");
  });

  it("注销或切换工作室时清掉全部平板静态缓存", () => {
    expect(cachesToClear([TABLET_CACHE_NAME, "tablet-static-p1b-0", "app-shell"])).toEqual([
      TABLET_CACHE_NAME,
      "tablet-static-p1b-0",
    ]);
    expect(TABLET_CACHE_NAME).toBe(`tablet-static-${TABLET_PWA_VERSION}`);
  });

  it("生成的脚本可解析，并且决策与策略函数一致", () => {
    const source = buildTabletServiceWorkerSource();
    expect(source).not.toMatch(/indexedDB|localStorage/i);
    expect(source).toContain("CLEAR_CACHES");
    expect(source).toContain("SKIP_WAITING");
    expect(source).toContain(TABLET_CACHE_NAME);
    expect(source).not.toContain('scope: "/"');
    const fakeSelf = { addEventListener() {}, skipWaiting() {}, clients: { claim() {} } };
    const toolbox = new Function(
      "self",
      "caches",
      `${source}; return { classifyTabletFetch, mayStoreStaticResponse, cachesToDelete, cachesToClear };`,
    )(fakeSelf, { open() {}, keys() {}, delete() {} }) as {
      classifyTabletFetch: typeof classifyTabletFetch;
      mayStoreStaticResponse: typeof mayStoreStaticResponse;
      cachesToDelete: typeof cachesToDelete;
      cachesToClear: typeof cachesToClear;
    };
    const apiInput = {
      method: "GET",
      url: `${APP}/api/studio/sync`,
      accept: "application/json",
      rsc: false,
      destination: "",
    };
    expect(toolbox.classifyTabletFetch(apiInput)).toEqual(classifyTabletFetch(apiInput));
    expect(
      toolbox.classifyTabletFetch({
        method: "GET",
        url: `${APP}/api/roast-batches`,
        accept: "application/json",
        rsc: false,
        destination: "",
      }).action,
    ).toBe("bypass");
    expect(
      toolbox.mayStoreStaticResponse("/api/studio/memberships", "application/json"),
    ).toBe(false);
    expect(toolbox.cachesToClear(["tablet-static-p1b-1", "other"])).toEqual(["tablet-static-p1b-1"]);
  });
});

import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ADR-008 根布局壳层矩阵。
 *
 * 改动前文件：src/app/layout.tsx
 * SHA-256：6ca6b6d9951d51dd37dbff60b0d2422d95193a4459bd912db4e3af835208d423
 * 行数：128。本预览分支的基线是 main e73b129，该文件与当时的四条判断一致。
 *
 * 改动前 bareShell 原文：
 *   pathname === "/login" ||
 *   pathname === "/welcome" ||
 *   pathname.startsWith("/invite") ||
 *   pathname.startsWith("/auth");
 * 包裹原文：{bareShell ? children : <AppShell>{children}</AppShell>}
 *
 * 下表 shell 列是改动前结果。bare = 不包 AppShell，app = 包 AppShell。
 * /invite 与 /auth 的前缀匹配是既有行为，本轮不收紧。
 */

const BEFORE: Array<[string, "bare" | "app"]> = [
  ["", "app"],
  ["/", "app"],
  ["/inventory", "app"],
  ["/inventory/receipts/new", "app"],
  ["/settings/studio", "app"],
  ["/settings/studio/members", "app"],
  ["/production", "app"],
  ["/production/roasts", "app"],
  ["/commerce", "app"],
  ["/ui-preview/lists", "app"],
  ["/login", "bare"],
  ["/login/extra", "app"],
  ["/welcome", "bare"],
  ["/welcome/extra", "app"],
  ["/invite", "bare"],
  ["/invite/accept", "bare"],
  ["/invitesomething", "bare"],
  ["/auth", "bare"],
  ["/auth/callback", "bare"],
  ["/auth/confirm", "bare"],
  ["/auth/logout", "bare"],
  ["/authextra", "bare"],
  ["/tablet", "app"],
  ["/tablet/", "app"],
  ["/tablet/session", "app"],
  ["/tabletsomething", "app"],
  ["/tablet-extra", "app"],
];

function shellBefore(pathname: string): "bare" | "app" {
  const bare =
    pathname === "/login" ||
    pathname === "/welcome" ||
    pathname.startsWith("/invite") ||
    pathname.startsWith("/auth");
  return bare ? "bare" : "app";
}

const headerState = vi.hoisted(() => ({ pathname: "/" }));

vi.mock("next/font/local", () => ({
  default: () => ({ variable: "font-mock" }),
}));

vi.mock("next/headers", () => ({
  headers: async () => ({
    get: (name: string) =>
      name === "x-pathname" ? headerState.pathname : null,
  }),
}));

vi.mock("@/components/layout/app-shell", async () => {
  const { createElement: create } = await import("react");
  return {
    AppShell: (props: { children?: ReactNode }) =>
      create("div", { id: "app-shell" }, props.children),
  };
});

vi.mock("@/components/dev/hide-next-dev-badge", () => ({
  HideNextDevBadge: () => null,
}));

vi.mock("./globals.css", () => ({}));

import RootLayout from "./layout";
import { isBareShellPath } from "@/lib/bare-shell-path";

function shellAfter(pathname: string): "bare" | "app" {
  return isBareShellPath(pathname) ? "bare" : "app";
}

beforeEach(() => {
  headerState.pathname = "/";
});

describe("ADR-008 改动前矩阵与改动后壳层", () => {
  it("记录的改动前矩阵与当时的四条判断一致", () => {
    for (const [pathname, shell] of BEFORE) {
      expect(shellBefore(pathname), pathname).toBe(shell);
    }
  });

  it("除 /tablet 精确路径和 /tablet/ 子路径外，壳层与改动前相同", () => {
    for (const [pathname, before] of BEFORE) {
      const after = shellAfter(pathname);
      if (
        pathname === "/tablet" ||
        pathname.startsWith("/tablet/")
      ) {
        expect(after, pathname).toBe("bare");
        expect(before, pathname).toBe("app");
      } else {
        expect(after, pathname).toBe(before);
      }
    }
  });

  it("/tabletsomething 与 /tablet-extra 仍包 AppShell", () => {
    expect(shellAfter("/tabletsomething")).toBe("app");
    expect(shellAfter("/tablet-extra")).toBe("app");
    expect(shellAfter("/table")).toBe("app");
  });
});

describe("RootLayout 按路径决定是否渲染 AppShell", () => {
  async function renderAt(pathname: string) {
    headerState.pathname = pathname;
    return renderToStaticMarkup(
      await RootLayout({
        children: createElement("h1", null, "页面"),
      }),
    );
  }

  it("/tablet 不渲染 AppShell", async () => {
    const html = await renderAt("/tablet");
    expect(html).toContain("<h1>页面</h1>");
    expect(html).not.toContain('id="app-shell"');
  });

  it("/tablet/session 不渲染 AppShell", async () => {
    const html = await renderAt("/tablet/session");
    expect(html).not.toContain('id="app-shell"');
  });

  it("Web 工作台、/tabletsomething、/login 与改动前一致", async () => {
    expect(await renderAt("/")).toContain('id="app-shell"');
    expect(await renderAt("/inventory")).toContain('id="app-shell"');
    expect(await renderAt("/tabletsomething")).toContain('id="app-shell"');
    expect(await renderAt("/login")).not.toContain('id="app-shell"');
    expect(await renderAt("/welcome")).not.toContain('id="app-shell"');
    expect(await renderAt("/invite/accept")).not.toContain('id="app-shell"');
    expect(await renderAt("/auth/callback")).not.toContain('id="app-shell"');
  });
});

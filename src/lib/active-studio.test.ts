import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ACTIVE_STUDIO_COOKIE,
  activeStudioCookieOptions,
  parseActiveStudioId,
} from "./active-studio";

const STUDIO_B = "22222222-2222-4222-8222-222222222222";

describe("当前工作室 Cookie（纯函数，无数据库）", () => {
  it("只接受工作室 uuid，拒绝角色名和残缺 id", () => {
    expect(parseActiveStudioId(STUDIO_B)).toBe(STUDIO_B);
    expect(parseActiveStudioId(STUDIO_B.toUpperCase())).toBe(STUDIO_B);
    expect(parseActiveStudioId("owner")).toBeNull();
    expect(parseActiveStudioId("studio-b")).toBeNull();
    expect(parseActiveStudioId("")).toBeNull();
    expect(parseActiveStudioId(null)).toBeNull();
  });

  it("Cookie 是 httpOnly，名字不是可当授权凭证的角色", () => {
    const options = activeStudioCookieOptions(true);
    expect(ACTIVE_STUDIO_COOKIE).toBe("active_studio_id");
    expect(options.httpOnly).toBe(true);
    expect(options.sameSite).toBe("lax");
    expect(options.secure).toBe(true);
    expect(options.path).toBe("/");
    expect(activeStudioCookieOptions(false).secure).toBe(false);
  });

  it("上下文实现不把工作室 id 写入 localStorage", () => {
    const sources = [
      "src/lib/active-studio.ts",
      "src/lib/active-studio-context.ts",
      "src/app/api/studio/active/route.ts",
      "src/app/api/studio/route.ts",
    ]
      .map((file) => readFileSync(resolve(process.cwd(), file), "utf8"))
      .join("\n");
    expect(sources).not.toMatch(/localStorage/);
    expect(sources).toMatch(/httpOnly:\s*true/);
  });
});

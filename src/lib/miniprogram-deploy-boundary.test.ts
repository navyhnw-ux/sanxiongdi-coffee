import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("小程序与网页部署边界", () => {
  it("Vercel 仅带入共享图片数据契约，根构建仍只跑 Next", () => {
    const ignore = readFileSync(resolve(process.cwd(), ".vercelignore"), "utf8");
    const rules = ignore
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("#"));
    // Reopening the parent directories must retain an exclusion at each level.
    expect(rules).toEqual([
      "apps/miniprogram/*",
      "!apps/miniprogram/src/",
      "apps/miniprogram/src/*",
      "!apps/miniprogram/src/domain/",
      "apps/miniprogram/src/domain/*",
      "!apps/miniprogram/src/domain/detail-media.ts",
    ]);

    const root = JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(root.scripts.build).toBe("next build");
    expect(root.scripts.build).not.toMatch(/miniprogram|taro/);

    const mini = JSON.parse(
      readFileSync(resolve(process.cwd(), "apps/miniprogram/package.json"), "utf8"),
    ) as { scripts: Record<string, string> };
    expect(mini.scripts["build:weapp"]).toContain("taro build --type weapp");
    expect(mini.scripts["build:weapp"]).toContain("stamp-wechat-project.mjs");
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const files = [
  "src/components/tablet/tablet-session.tsx",
  "src/app/tablet/layout.tsx",
  "src/lib/tablet-pwa-policy.ts",
];

describe("平板品牌字", () => {
  it("壳层、标题和安装清单都写三兄弟咖啡，不把啡写成第二个咖", () => {
    for (const file of files) {
      const source = readFileSync(resolve(process.cwd(), file), "utf8");
      expect(source).toContain("三兄弟咖啡");
      expect(source).not.toContain("三兄弟咖咖");
      expect(source).not.toContain("平板跟随");
      expect(source).not.toContain("不能离线写入");
    }
  });
});

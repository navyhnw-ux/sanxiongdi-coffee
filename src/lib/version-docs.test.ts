import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function read(rel: string) {
  return readFileSync(resolve(process.cwd(), rel), "utf8");
}

describe("文档版本统一 V2.2 / UI V1.0 / R8.2", () => {
  it("README / PRODUCT / DESIGN 均声明三套版本", () => {
    for (const file of ["README.md", "PRODUCT.md", "DESIGN.md"]) {
      const text = read(file);
      expect(text, file).toMatch(/V2\.2/);
      expect(text, file).toMatch(/V1\.0/);
      expect(text, file).toMatch(/R8\.2/);
    }
  });

  it("历史 impeccable 审计标 archived", () => {
    expect(read("docs/impeccable-audit-r4.md")).toMatch(/archived/i);
    expect(read("docs/impeccable-audit-r5.md")).toMatch(/archived/i);
  });

  it("CI workflow 覆盖 lint/typecheck/test/build/migration", () => {
    const yml = read(".github/workflows/ci.yml");
    expect(yml).toMatch(/npm run lint/);
    expect(yml).toMatch(/npm run typecheck/);
    expect(yml).toMatch(/npm test/);
    expect(yml).toMatch(/npm run build/);
    expect(yml).toMatch(/check:migrations|check-migration-drift/);
  });
});

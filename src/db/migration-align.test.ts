import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("远程 migration 只读对齐脚本", () => {
  it("样例快照（含拆分别名、缺 R8.2）退出 0 并提示待 apply", () => {
    const script = resolve(process.cwd(), "scripts/check-remote-migration-align.mjs");
    const fixture = resolve(
      process.cwd(),
      "fixtures/migrations/remote-schema-migrations.sample.json",
    );
    const out = execFileSync(process.execPath, [script, fixture], {
      encoding: "utf8",
    });
    expect(out).toMatch(/待用户确认后 apply/);
    expect(out).toMatch(/r82_accept_studio_invite/);
    expect(out).toMatch(/r82_inventory_rpc/);
    expect(out).toMatch(/OK/);
  });
});

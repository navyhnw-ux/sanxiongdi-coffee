import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { StudioRole } from "@/lib/studio-roles";
import {
  decideRecipeReadAccess,
  decideWriteApiAccess,
  expectedRecipeRlsAllowsViewerSelect,
  RECIPE_DETAIL_TABLES,
  WRITE_API_KEYS,
} from "./role-access-matrix";

const ROLES: StudioRole[] = ["owner", "manager", "roaster", "viewer"];

describe("四角色写接口矩阵（无真实 JWT；逻辑层等价）", () => {
  it("viewer 拒绝全部业务写接口；owner/manager/roaster 允许库存写", () => {
    for (const api of WRITE_API_KEYS) {
      if (api === "members_invite" || api === "recipe_publish") continue;
      expect(decideWriteApiAccess("viewer", api)).toBe("deny");
      expect(decideWriteApiAccess("owner", api)).toBe("allow");
      expect(decideWriteApiAccess("manager", api)).toBe("allow");
      expect(decideWriteApiAccess("roaster", api)).toBe("allow");
    }
  });

  it("成员邀请仅 owner/manager；配方发布仅 owner/manager", () => {
    expect(decideWriteApiAccess("owner", "members_invite")).toBe("allow");
    expect(decideWriteApiAccess("manager", "members_invite")).toBe("allow");
    expect(decideWriteApiAccess("roaster", "members_invite")).toBe("deny");
    expect(decideWriteApiAccess("viewer", "members_invite")).toBe("deny");

    expect(decideWriteApiAccess("owner", "recipe_publish")).toBe("allow");
    expect(decideWriteApiAccess("manager", "recipe_publish")).toBe("allow");
    expect(decideWriteApiAccess("roaster", "recipe_publish")).toBe("deny");
    expect(decideWriteApiAccess("viewer", "recipe_publish")).toBe("deny");
  });

  it("配方读取：前三种允许，viewer 拒绝", () => {
    expect(decideRecipeReadAccess("owner")).toBe("allow");
    expect(decideRecipeReadAccess("manager")).toBe("allow");
    expect(decideRecipeReadAccess("roaster")).toBe("allow");
    expect(decideRecipeReadAccess("viewer")).toBe("deny");
    expect(expectedRecipeRlsAllowsViewerSelect()).toBe(false);
  });

  it("矩阵覆盖全部角色 × 写接口", () => {
    const cells = ROLES.length * WRITE_API_KEYS.length;
    let counted = 0;
    for (const role of ROLES) {
      for (const api of WRITE_API_KEYS) {
        const d = decideWriteApiAccess(role, api);
        expect(d === "allow" || d === "deny").toBe(true);
        counted += 1;
      }
    }
    expect(counted).toBe(cells);
  });
});

describe("RLS 策略 SQL 级断言（读 migration 文本；非线上 JWT）", () => {
  const sql = readFileSync(
    resolve(process.cwd(), "supabase/migrations/20261115_studios_members.sql"),
    "utf8",
  );

  it("配方明细表 select 策略对 viewer 不可读（has_studio_role 不含 viewer）", () => {
    for (const table of RECIPE_DETAIL_TABLES) {
      const policyRe = new RegExp(
        `create policy ${table}_select[\\s\\S]*?for select[\\s\\S]*?;`,
        "i",
      );
      const match = sql.match(policyRe);
      expect(match, `缺少 ${table}_select`).toBeTruthy();
      const block = match![0];
      // viewer 不得出现在可读角色数组；应要求 owner/manager/roaster
      expect(block).toMatch(/has_studio_role/);
      expect(block).not.toMatch(/ARRAY\[[^\]]*viewer[^\]]*\]/i);
      expect(block).toMatch(/owner/);
      expect(block).toMatch(/manager/);
      expect(block).toMatch(/roaster/);
    }
  });

  it("业务写策略要求 has_studio_role 可写角色", () => {
    expect(sql).toMatch(/inventory_balances_insert[\s\S]*has_studio_role/i);
    expect(sql).toMatch(/finished_lots_update[\s\S]*has_studio_role/i);
  });
});

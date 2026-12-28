import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  INVENTORY_RPC_OPS,
  inventoryRpcFunctionName,
  rolesAllowedForInventoryRpc,
  shouldUsePostgresRpc,
} from "./inventory-rpc";

describe("inventory-rpc 约定", () => {
  it("云端有凭据时必须走 Postgres RPC", () => {
    expect(shouldUsePostgresRpc({ supabaseConfigured: true })).toBe(true);
    expect(shouldUsePostgresRpc({ supabaseConfigured: false })).toBe(false);
  });

  it("每项 RPC 对 viewer 拒绝，对可写角色开放", () => {
    for (const op of INVENTORY_RPC_OPS) {
      const roles = rolesAllowedForInventoryRpc(op);
      expect(roles).toContain("owner");
      expect(roles).toContain("manager");
      expect(roles).toContain("roaster");
      expect(roles).not.toContain("viewer" as never);
    }
  });

  it("migration 为每个关键 op 提供受保护的 RPC 函数", () => {
    const path = resolve(
      process.cwd(),
      "supabase/migrations/20261116_r82_inventory_rpc.sql",
    );
    expect(existsSync(path), "缺少 inventory RPC migration").toBe(true);
    const sql = readFileSync(path, "utf8") + readFileSync(
      resolve(process.cwd(), "supabase/migrations/20261207152720_studio_order_create_idempotency.sql"),
      "utf8",
    );
    const releaseSql = readFileSync(resolve(process.cwd(), "supabase/migrations/20261213010200_release_finished_lot.sql"), "utf8");
    const counterSql = readFileSync(resolve(process.cwd(), "supabase/migrations/20261213012704_atomic_counter_stock.sql"), "utf8");
    const staffSql = readFileSync(resolve(process.cwd(), "supabase/migrations/20261227161903_atomic_staff_receipt_roast_issue.sql"), "utf8");
    const productionSql = readFileSync(resolve(process.cwd(), "supabase/migrations/20261228162542_staff_production_disambiguate_variables.sql"), "utf8");
    expect(productionSql).toMatch(/security invoker/i);
    expect(staffSql).toMatch(/security invoker/i);
    expect(staffSql).toMatch(/revoke all on function/i);
    expect(sql + releaseSql).toMatch(/security definer/i);
    expect(sql).toMatch(/private\.has_studio_role/);
    for (const op of INVENTORY_RPC_OPS) {
      const fn = inventoryRpcFunctionName(op);
      expect(sql + releaseSql + counterSql + staffSql + productionSql, `缺少 ${fn}`).toMatch(
        new RegExp(`create or replace function public\\.${fn}`, "i"),
      );
    }
  });
});

/**
 * R8.2 P0-2：库存原子 RPC 操作名与云端路由约定。
 * 纯类型 / 纯函数，供客户端与测试共用。
 */

export const INVENTORY_RPC_OPS = [
  "create_order_draft",
  "counter_confirm",
  "counter_cancel",
  "counter_reserve",
  "counter_ship",
  "create_goods_receipt",
  "post_goods_receipt",
  "reverse_goods_receipt",
  "release_green_quality",
  "release_finished_quality",
  "reserve_green",
  "release_green_reservation",
  "roast_issue",
  "issue_roast_batch",
  "staff_production",
  "roast_return",
  "finish_roast_batch",
  "post_blend",
  "post_packaging",
  "reserve_finished",
  "post_shipment",
  "receive_return_qc",
  "resolve_return_qc",
] as const;

export type InventoryRpcOp = (typeof INVENTORY_RPC_OPS)[number];

/** Postgres 函数名（public schema） */
export function inventoryRpcFunctionName(op: InventoryRpcOp): string {
  return `r82_${op}`;
}

/** 云端写路径：有凭据时必须走 RPC，禁止「SQLite 成功后再整库 push」作为裁决者。 */
export function shouldUsePostgresRpc(options: {
  supabaseConfigured: boolean;
}): boolean {
  return options.supabaseConfigured;
}

export function isInventoryRpcOp(value: string): value is InventoryRpcOp {
  return (INVENTORY_RPC_OPS as readonly string[]).includes(value);
}

/** 写业务所需最低角色（viewer 一律拒绝） */
export function rolesAllowedForInventoryRpc(
  op: InventoryRpcOp,
): Array<"owner" | "manager" | "roaster"> {
  void op;
  return ["owner", "manager", "roaster"];
}

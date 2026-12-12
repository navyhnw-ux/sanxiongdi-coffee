import type { SupabaseClient } from "@supabase/supabase-js";
import {
  inventoryRpcFunctionName,
  type InventoryRpcOp,
} from "@/domain/inventory-rpc";
import { err, ok, type DomainErrorCode, type Result } from "@/domain/result";

export type InventoryRpcResult = {
  ok: boolean;
  idempotent?: boolean;
  [key: string]: unknown;
};

function mapRpcMessage(message: string): {
  code: DomainErrorCode;
  message: string;
} {
  const raw = message.toUpperCase();
  if (raw.includes("UNAUTHENTICATED")) {
    return { code: "UNAUTHENTICATED", message: "请先登录" };
  }
  if (raw.includes("ENTITLEMENT_REQUIRED")) {
    return { code: "ENTITLEMENT_REQUIRED", message: "当前工作室套餐未开放此操作，请查看会员与套餐。" };
  }
  if (raw.includes("FORBIDDEN")) {
    return { code: "FORBIDDEN", message: "当前角色无权改写库存" };
  }
  if (raw.includes("NOT_FOUND")) {
    return { code: "NOT_FOUND", message: "记录不存在" };
  }
  if (raw.includes("INSUFFICIENT_STOCK")) {
    return { code: "INSUFFICIENT_STOCK", message: "库存不足" };
  }
  if (raw.includes("QUALITY_BLOCKED")) {
    return { code: "QUALITY_BLOCKED", message: "质量状态未放行，禁止扣减" };
  }
  if (raw.includes("CONFLICT_IDEMPOTENCY_KEY")) {
    return { code: "CONFLICT", message: "此建单请求编号已用于其他订单内容" };
  }
  if (raw.includes("CONFLICT")) {
    return { code: "CONFLICT", message: "单据状态冲突" };
  }
  if (raw.includes("INVALID_INPUT")) {
    return { code: "INVALID_INPUT", message: "参数无效" };
  }
  return { code: "RPC_FAILED", message };
}

/** 调用 Postgres 库存原子 RPC（云端写路径裁决者）。 */
export async function invokeInventoryRpc(
  supabase: SupabaseClient,
  studioId: string,
  op: InventoryRpcOp,
  payload: Record<string, unknown>,
): Promise<Result<InventoryRpcResult>> {
  const fn = inventoryRpcFunctionName(op);
  const { data, error } = await supabase.rpc(fn, {
    p_studio_id: studioId,
    p_payload: payload,
  });
  if (error) {
    const mapped = mapRpcMessage(error.message);
    return err(mapped.code, mapped.message, { rpc: fn, raw: error.message });
  }
  if (!data || typeof data !== "object") {
    return err("RPC_FAILED", "RPC 返回空结果", { rpc: fn });
  }
  return ok(data as InventoryRpcResult);
}

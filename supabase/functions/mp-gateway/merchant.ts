import type { GatewayData } from "./commerce.ts";

type MerchantRow = {
  id: string; code: string; status: string; total_minor: number; confirmed_at: string | null; created_at: string;
};

const fields = "id,code,status,total_minor,confirmed_at,created_at";
const headers = { "Cache-Control": "no-store" };
const canWrite = (role: string) => ["owner", "manager", "roaster"].includes(role);
const workspaceId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

const messages: Record<string, [number, string]> = {
  INVALID_INPUT: [400, "请检查接单状态、承运商及运单号"],
  FORBIDDEN: [403, "当前身份不能执行该工作室的操作"],
  NOT_FOUND: [404, "找不到订单"],
  CONFLICT: [409, "当前订单不能执行该操作"],
  INSUFFICIENT_STOCK: [422, "订单剩余预留库存不足"],
  IDEMPOTENCY_MISMATCH: [409, "发货重试与原操作内容不一致"],
  STOCK_INVARIANT_VIOLATION: [409, "库存账本状态已变化，请核对库存后重试"],
};

function failure(code: string) {
  const [status, message] = messages[code];
  return Response.json({ ok: false, error: { code, message } }, { status, headers });
}

function merchantOrder(row: MerchantRow, writable: boolean) {
  const accepted = Boolean(row.confirmed_at);
  return {
    id: row.id, code: row.code, createdAt: row.created_at,
    publicStage: accepted ? "已接单" : "已下单",
    externalStatus: ({
      awaiting_confirmation: "待商家确认", confirmed: "已确认，待发货", preparing: "备货中",
      partially_shipped: "部分发货", shipped: "已发货", completed: "已完成", cancelled: "已取消",
    } as Record<string, string>)[row.status] ?? "待处理",
    totalText: `¥${(row.total_minor / 100).toFixed(2)}`,
    canAdvance: writable && row.status === "awaiting_confirmation",
    canShip: writable && ["confirmed", "preparing", "partially_shipped"].includes(row.status),
  };
}

export function isMerchantOrderRoute(path: string, method: string) {
  return (path === "/merchant/orders" && method === "GET") ||
    (method === "POST" && /^\/merchant\/orders\/[A-Za-z0-9_-]{1,96}\/(?:progress|ship)$/.test(path));
}

export async function handleMerchantOrders(
  request: Request, path: string, api: GatewayData, actorId: string,
  readBody: (request: Request, limit?: number) => Promise<Record<string, unknown> | null>,
  hash: (value: string) => Promise<string>,
) {
  const studioId = new URL(request.url).searchParams.get("workspace") ?? "";
  if (!workspaceId.test(studioId)) return failure("FORBIDDEN");
  const membership = (await api.rows<{ role: string }>("studio_members", "role", {
    studio_id: `eq.${studioId}`, user_id: `eq.${actorId}`, status: "eq.active",
  }, 1))[0];
  if (!membership || (!canWrite(membership.role) && membership.role !== "viewer")) return failure("FORBIDDEN");

  const base = { studio_id: `eq.${studioId}` };
  if (request.method === "GET") {
    const rows = await api.rows<MerchantRow>("mp_orders", fields, { ...base, order: "created_at.desc,id.desc" }, 100);
    return Response.json({ ok: true, value: { items: rows.map((row) => merchantOrder(row, canWrite(membership.role))) } }, { headers });
  }
  if (!canWrite(membership.role)) return failure("FORBIDDEN");

  const [, , , orderId, action] = path.split("/");
  const body = await readBody(request, 8192);
  try {
    if (action === "progress") {
      if (body?.stage !== "已接单") return failure("INVALID_INPUT");
      await api.rpc("mp_confirm_merchant_order", { p_studio_id: studioId, p_actor_id: actorId, p_order_id: orderId });
      const row = (await api.rows<MerchantRow>("mp_orders", fields, { ...base, id: `eq.${orderId}` }, 1))[0];
      if (!row) return failure("NOT_FOUND");
      return Response.json({ ok: true, value: { order: merchantOrder(row, true) } }, { headers });
    }

    const key = request.headers.get("Idempotency-Key") ?? "";
    const carrierName = typeof body?.carrierName === "string" ? body.carrierName.trim() : "";
    const trackingNumber = typeof body?.trackingNumber === "string" ? body.trackingNumber.trim() : "";
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(key) || !carrierName || carrierName.length > 60 ||
        !trackingNumber || trackingNumber.length > 100 || body?.lines !== undefined) return failure("INVALID_INPUT");
    const shipment = await api.rpc<{ shipmentId: string; idempotent: boolean }>("mp_ship_merchant_order", {
      p_actor_id: actorId, p_payload: {
        studioId, orderId, carrierName, trackingNumber, idempotencyKey: key,
        requestHash: await hash(JSON.stringify({ carrierName, trackingNumber })),
      },
    });
    return Response.json({ ok: true, value: {
      shipmentId: shipment.shipmentId, idempotent: shipment.idempotent,
    } }, { headers });
  } catch (cause) {
    const code = cause instanceof Error ? cause.message : "";
    if (Object.hasOwn(messages, code)) return failure(code);
    throw cause;
  }
}

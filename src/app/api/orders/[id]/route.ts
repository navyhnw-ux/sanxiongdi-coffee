import { getDb } from "@/db/client";
import { jsonError, jsonOk } from "@/lib/api";
import { getOrderDetail } from "@/services/commerce-service";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const detail = getOrderDetail(getDb(), id);
  if (!detail) return jsonError("NOT_FOUND", "找不到订单", 404);
  return jsonOk(detail);
}

import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonError, jsonOk } from "@/lib/api";
import { getOrderDetail } from "@/services/commerce-service";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return studioApiRead(async (db, ownerId) => {
    const { id } = await ctx.params;
    const detail = getOrderDetail(db, id, ownerId);
    if (!detail) return jsonError("NOT_FOUND", "找不到订单", 404);
    return jsonOk(detail);

  });
}

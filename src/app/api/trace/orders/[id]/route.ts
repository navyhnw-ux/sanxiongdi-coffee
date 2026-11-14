import { getDb } from "@/db/client";
import { jsonError, jsonOk } from "@/lib/api";
import { traceOrderChain } from "@/services/trace-service";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const chain = traceOrderChain(getDb(), id);
  if (!chain) return jsonError("NOT_FOUND", "找不到订单", 404);
  return jsonOk(chain);
}

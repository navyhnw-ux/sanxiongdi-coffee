import { studioLedgerWrite } from "@/db/runtime";
import { jsonError } from "@/lib/api";
import { reserveFinishedGoods } from "@/services/commerce-service";

export const runtime = "nodejs";

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as {
    orderItemId?: string;
    finishedLotId?: string;
    quantityBags?: number;
    idempotencyKey?: string;
    replayOnly?: boolean;
  } | null;
  if (!body?.orderItemId || !body.finishedLotId || body.quantityBags == null || !body.idempotencyKey) {
    return jsonError("INVALID_INPUT", "预留参数不完整");
  }
  const input = {
    orderId: id,
    orderItemId: body.orderItemId,
    finishedLotId: body.finishedLotId,
    quantityBags: body.quantityBags,
    idempotencyKey: body.idempotencyKey,
    replayOnly: body.replayOnly === true,
  };
  return studioLedgerWrite(
    "counter_reserve",
    () => input,
    (db, ownerId) => reserveFinishedGoods(db, input, ownerId),
  );
}

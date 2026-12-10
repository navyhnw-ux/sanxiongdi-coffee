import { studioApi } from "@/db/runtime";
import { jsonError, jsonResult } from "@/lib/api";
import { reserveFinishedGoods } from "@/services/commerce-service";

export const runtime = "nodejs";

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return studioApi(async (db, ownerId) => {
    const { id } = await ctx.params;
    const body = (await req.json()) as {
      orderItemId?: string;
      finishedLotId?: string;
      quantityBags?: number;
      idempotencyKey?: string;
      replayOnly?: boolean;
    };
    if (
      !body.orderItemId ||
      !body.finishedLotId ||
      body.quantityBags == null ||
      !body.idempotencyKey
    ) {
      return jsonError("INVALID_INPUT", "预留参数不完整");
    }
    return jsonResult(
      reserveFinishedGoods(db, {
        orderId: id,
        orderItemId: body.orderItemId,
        finishedLotId: body.finishedLotId,
        quantityBags: body.quantityBags,
        idempotencyKey: body.idempotencyKey,
        replayOnly: body.replayOnly === true,
      }, ownerId),
    );

  });
}

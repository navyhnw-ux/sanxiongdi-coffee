import { studioLedgerWrite } from "@/db/runtime";
import { cancelOrder } from "@/services/commerce-service";

export const runtime = "nodejs";

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  return studioLedgerWrite(
    "counter_cancel",
    () => ({ orderId: id }),
    (db, ownerId) => cancelOrder(db, id, ownerId),
  );
}

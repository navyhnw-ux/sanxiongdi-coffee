import { studioLedgerWrite } from "@/db/runtime";
import { confirmOrder } from "@/services/commerce-service";

export const runtime = "nodejs";

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  return studioLedgerWrite(
    "counter_confirm",
    () => ({ orderId: id }),
    (db, ownerId) => confirmOrder(db, id, ownerId),
  );
}

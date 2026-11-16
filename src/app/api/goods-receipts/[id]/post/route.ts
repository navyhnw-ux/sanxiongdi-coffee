export const runtime = "nodejs";

import { studioLedgerWrite } from "@/db/runtime";
import { postInventoryDocument } from "@/services/inventory-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    idempotencyKey?: string;
  };
  return studioLedgerWrite(
    "post_goods_receipt",
    () => ({
      documentId: id,
      idempotencyKey: body.idempotencyKey ?? "",
    }),
    (db, ownerId) =>
      postInventoryDocument(
        db,
        { documentId: id, idempotencyKey: body.idempotencyKey },
        ownerId,
      ),
  );
}

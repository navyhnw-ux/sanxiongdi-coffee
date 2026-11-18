export const runtime = "nodejs";

import { studioLedgerWrite } from "@/db/runtime";
import { jsonError } from "@/lib/api";
import { reverseInventoryDocument } from "@/services/inventory-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as {
    reason?: string;
    idempotencyKey?: string;
  } | null;
  if (!body?.reason || !body.idempotencyKey) {
    return jsonError("INVALID_INPUT", "reason 与 idempotencyKey 必填");
  }
  return studioLedgerWrite(
    "reverse_goods_receipt",
    () => ({
      documentId: id,
      reason: body.reason,
      idempotencyKey: body.idempotencyKey,
    }),
    (db, ownerId) =>
      reverseInventoryDocument(
        db,
        {
          documentId: id,
          reason: body.reason!,
          idempotencyKey: body.idempotencyKey!,
        },
        ownerId,
      ),
  );
}

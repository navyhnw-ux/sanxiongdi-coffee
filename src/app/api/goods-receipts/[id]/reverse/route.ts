export const runtime = "nodejs";

import { studioApi } from "@/db/runtime";
import { jsonError, jsonResult } from "@/lib/api";
import { reverseInventoryDocument } from "@/services/inventory-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return studioApi(async (db, ownerId) => {
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      reason?: string;
      idempotencyKey?: string;
    } | null;
    if (!body?.reason || !body.idempotencyKey) {
      return jsonError("INVALID_INPUT", "reason 与 idempotencyKey 必填");
    }
    return jsonResult(
      reverseInventoryDocument(db, {
        documentId: id,
        reason: body.reason,
        idempotencyKey: body.idempotencyKey,
      }, ownerId),
    );

  });
}

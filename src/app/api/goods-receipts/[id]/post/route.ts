export const runtime = "nodejs";

import { studioApi } from "@/db/runtime";
import { jsonResult } from "@/lib/api";
import { postInventoryDocument } from "@/services/inventory-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return studioApi(async (db, ownerId) => {
    const { id } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      idempotencyKey?: string;
    };
    return jsonResult(
      postInventoryDocument(db, {
        documentId: id,
        idempotencyKey: body.idempotencyKey,
      }, ownerId),
    );

  });
}

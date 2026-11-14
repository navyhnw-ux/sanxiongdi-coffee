export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonResult } from "@/lib/api";
import { postInventoryDocument } from "@/services/inventory-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    idempotencyKey?: string;
  };
  return jsonResult(
    postInventoryDocument(getDb(), {
      documentId: id,
      idempotencyKey: body.idempotencyKey,
    }),
  );
}

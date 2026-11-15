import { studioApi } from "@/db/runtime";
import { jsonError, jsonResult } from "@/lib/api";
import { reverseInventoryDocument } from "@/services/inventory-service";

export const runtime = "nodejs";

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return studioApi(async (db, ownerId) => {
    const { id } = await ctx.params;
    const body = (await req.json()) as {
      reason?: string;
      idempotencyKey?: string;
    };
    if (!body.reason?.trim() || !body.idempotencyKey) {
      return jsonError("INVALID_INPUT", "冲销原因与幂等键必填");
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

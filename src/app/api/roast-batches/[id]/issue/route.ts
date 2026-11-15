export const runtime = "nodejs";

import { studioApi } from "@/db/runtime";
import { jsonError, jsonResult } from "@/lib/api";
import { confirmRoastIssue } from "@/services/roast-service";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  return studioApi(async (db, ownerId) => {
    const { id } = await params;
    const body = (await request.json().catch(() => null)) as {
      idempotencyKey?: string;
    } | null;
    if (!body?.idempotencyKey) {
      return jsonError("INVALID_INPUT", "idempotencyKey 必填");
    }
    return jsonResult(
      confirmRoastIssue(db, {
        batchId: id,
        idempotencyKey: body.idempotencyKey,
      }, ownerId),
    );

  });
}

export const runtime = "nodejs";

import { studioApi } from "@/db/runtime";
import { jsonError, jsonResult } from "@/lib/api";
import { returnRoastMaterial } from "@/services/roast-service";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  return studioApi(async (db, ownerId) => {
    const { id } = await params;
    const body = (await request.json().catch(() => null)) as {
      inputLineId?: string;
      quantityGrams?: number;
      idempotencyKey?: string;
    } | null;
    if (
      !body?.inputLineId ||
      body.quantityGrams == null ||
      !body.idempotencyKey
    ) {
      return jsonError(
        "INVALID_INPUT",
        "inputLineId、quantityGrams、idempotencyKey 必填",
      );
    }
    return jsonResult(
      returnRoastMaterial(db, {
        batchId: id,
        inputLineId: body.inputLineId,
        quantityGrams: body.quantityGrams,
        idempotencyKey: body.idempotencyKey,
      }, ownerId),
    );

  });
}

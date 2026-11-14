export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonError, jsonResult } from "@/lib/api";
import { updateRoastWeights } from "@/services/roast-service";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as {
    actualInputGrams?: number;
    dropOutputGrams?: number;
    outputMeasurePoint?: string | null;
  } | null;
  if (body?.actualInputGrams == null || body?.dropOutputGrams == null) {
    return jsonError(
      "INVALID_INPUT",
      "actualInputGrams 与 dropOutputGrams 必填",
    );
  }
  return jsonResult(
    updateRoastWeights(getDb(), {
      batchId: id,
      actualInputGrams: body.actualInputGrams,
      dropOutputGrams: body.dropOutputGrams,
      outputMeasurePoint: body.outputMeasurePoint,
    }),
  );
}

import { getDb } from "@/db/client";
import { jsonError, jsonResult } from "@/lib/api";
import { runPostRoastBlend } from "@/services/production-service";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const body = (await req.json()) as {
    recipeVersionId?: string;
    title?: string;
    targetInputGrams?: number;
    lots?: Array<{ roastedLotId: string; unitCostPerGramMinor?: number }>;
    idempotencyKey?: string;
    isDemo?: boolean;
  };
  if (
    !body.recipeVersionId ||
    !body.title ||
    body.targetInputGrams == null ||
    !body.lots?.length ||
    !body.idempotencyKey
  ) {
    return jsonError("INVALID_INPUT", "拼配参数不完整");
  }
  return jsonResult(
    runPostRoastBlend(getDb(), {
      recipeVersionId: body.recipeVersionId,
      title: body.title,
      targetInputGrams: body.targetInputGrams,
      lots: body.lots,
      idempotencyKey: body.idempotencyKey,
      isDemo: body.isDemo,
    }),
    201,
  );
}

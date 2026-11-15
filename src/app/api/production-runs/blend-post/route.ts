import { studioApi } from "@/db/runtime";
import { jsonError, jsonResult } from "@/lib/api";
import { runPostRoastBlend } from "@/services/production-service";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return studioApi(async (db, ownerId) => {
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
      runPostRoastBlend(db, {
        recipeVersionId: body.recipeVersionId,
        title: body.title,
        targetInputGrams: body.targetInputGrams,
        lots: body.lots,
        idempotencyKey: body.idempotencyKey,
        isDemo: body.isDemo,
      }, ownerId),
      201,
    );

  });
}

import { studioLedgerWrite } from "@/db/runtime";
import { jsonError } from "@/lib/api";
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
  return studioLedgerWrite(
    "post_blend",
    () => ({
      title: body.title,
      outputGrams: body.targetInputGrams,
      idempotencyKey: body.idempotencyKey,
      inputs: body.lots!.map((lot) => ({
        roastedLotId: lot.roastedLotId,
        grams: Math.floor(
          (body.targetInputGrams! || 0) / Math.max(body.lots!.length, 1),
        ),
      })),
    }),
    (db, ownerId) =>
      runPostRoastBlend(
        db,
        {
          recipeVersionId: body.recipeVersionId!,
          title: body.title!,
          targetInputGrams: body.targetInputGrams!,
          lots: body.lots!,
          idempotencyKey: body.idempotencyKey!,
          isDemo: body.isDemo,
        },
        ownerId,
      ),
    201,
  );
}

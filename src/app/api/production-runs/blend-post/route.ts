import { studioApiRecipeRead, studioLedgerWrite } from "@/db/runtime";
import { jsonError, jsonOk } from "@/lib/api";
import { getProductionRunDetail, runPostRoastBlend } from "@/services/production-service";

import { isSupabaseConfigured } from "@/lib/supabase/env";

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
  const response = await studioLedgerWrite(
    "staff_production",
    () => ({ operation: "blend", recipeVersionId: body.recipeVersionId,
      title: body.title, targetInputGrams: body.targetInputGrams, lots: body.lots,
      idempotencyKey: body.idempotencyKey }),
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
  if (!response.ok || !isSupabaseConfigured()) return response;
  const result = await response.json() as { value?: { runId?: string } };
  const runId = result.value?.runId;
  if (!runId) return jsonError("RPC_FAILED", "生产结果未确认，请使用原请求重试。", 503);
  return studioApiRecipeRead((db, ownerId) => {
    const detail = getProductionRunDetail(db, runId, ownerId);
    return detail ? jsonOk(detail, 201) : jsonError("RPC_FAILED", "拼配已提交，请刷新生产记录。", 503);
  });
}

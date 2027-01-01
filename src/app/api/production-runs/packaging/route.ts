import { studioApiRecipeRead, studioLedgerWrite } from "@/db/runtime";
import { jsonError, jsonOk } from "@/lib/api";
import { getProductionRunDetail, runPackagingProduction } from "@/services/production-service";

import { isSupabaseConfigured } from "@/lib/supabase/env";

export const runtime = "nodejs";

export async function POST(req: Request) {
    const body = (await req.json()) as {
      packagingBomId?: string;
      roastedLotId?: string;
      roastedLotInputs?: Array<{
        roastedLotId: string;
        quantityGrams: number;
        unitCostPerGramMinor?: number;
      }>;
      title?: string;
      targetBags?: number;
      goodBags?: number;
      lossGrams?: number;
      lossReason?: string | null;
      roastedUnitCostPerGramMinor?: number;
      idempotencyKey?: string;
      isDemo?: boolean;
    };
    const multiInputs = body.roastedLotInputs;
    const validMultiInputs =
      multiInputs === undefined ||
      (Array.isArray(multiInputs) &&
        multiInputs.length > 0 &&
        multiInputs.every((item) =>
          item &&
          typeof item.roastedLotId === "string" &&
          item.roastedLotId.trim().length > 0 &&
          Number.isInteger(item.quantityGrams) &&
          item.quantityGrams > 0 &&
          (item.unitCostPerGramMinor === undefined ||
            (Number.isInteger(item.unitCostPerGramMinor) && item.unitCostPerGramMinor >= 0)),
        ));
    if (!validMultiInputs) {
      return jsonError("INVALID_INPUT", "熟豆批次投入必须是有效的批次与正整数克数");
    }
    if (
      !body.packagingBomId ||
      (!body.roastedLotId && !body.roastedLotInputs?.length) ||
      !body.title ||
      body.targetBags == null ||
      body.goodBags == null ||
      !body.idempotencyKey
    ) {
      return jsonError("INVALID_INPUT", "包装参数不完整");
    }
    const response = await studioLedgerWrite("staff_production",
      () => ({...body, operation:"package"}), (db,ownerId)=>
      runPackagingProduction(db, {
        packagingBomId: body.packagingBomId!,
        roastedLotId: body.roastedLotId,
        roastedLotInputs: body.roastedLotInputs,
        title: body.title!,
        targetBags: body.targetBags!,
        goodBags: body.goodBags!,
        lossGrams: body.lossGrams,
        lossReason: body.lossReason,
        roastedUnitCostPerGramMinor: body.roastedUnitCostPerGramMinor,
        idempotencyKey: body.idempotencyKey!,
        isDemo: body.isDemo,
      }, ownerId),
      201,
    );
    if (!response.ok || !isSupabaseConfigured()) return response;
    const result = await response.json() as { value?: { runId?: string } };
    const runId = result.value?.runId;
    if (!runId) return jsonError("RPC_FAILED", "包装结果未确认，请使用原请求重试。", 503);
    return studioApiRecipeRead((db, ownerId) => {
      const detail = getProductionRunDetail(db, runId, ownerId);
      return detail ? jsonOk(detail,201) : jsonError("RPC_FAILED","包装已提交，请刷新生产记录。",503);
    });
}

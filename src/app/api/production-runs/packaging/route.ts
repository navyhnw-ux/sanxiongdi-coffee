import { studioApi } from "@/db/runtime";
import { jsonError, jsonResult } from "@/lib/api";
import { runPackagingProduction } from "@/services/production-service";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return studioApi(async (db, ownerId) => {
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
    return jsonResult(
      runPackagingProduction(db, {
        packagingBomId: body.packagingBomId,
        roastedLotId: body.roastedLotId,
        roastedLotInputs: body.roastedLotInputs,
        title: body.title,
        targetBags: body.targetBags,
        goodBags: body.goodBags,
        lossGrams: body.lossGrams,
        lossReason: body.lossReason,
        roastedUnitCostPerGramMinor: body.roastedUnitCostPerGramMinor,
        idempotencyKey: body.idempotencyKey,
        isDemo: body.isDemo,
      }, ownerId),
      201,
    );

  });
}

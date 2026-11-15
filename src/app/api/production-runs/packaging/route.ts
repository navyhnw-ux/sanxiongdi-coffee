import { studioApi } from "@/db/runtime";
import { jsonError, jsonResult } from "@/lib/api";
import { runPackagingProduction } from "@/services/production-service";

export const runtime = "nodejs";

export async function POST(req: Request) {
  return studioApi(async (db, ownerId) => {
    const body = (await req.json()) as {
      packagingBomId?: string;
      roastedLotId?: string;
      title?: string;
      targetBags?: number;
      goodBags?: number;
      lossGrams?: number;
      lossReason?: string | null;
      roastedUnitCostPerGramMinor?: number;
      idempotencyKey?: string;
      isDemo?: boolean;
    };
    if (
      !body.packagingBomId ||
      !body.roastedLotId ||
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

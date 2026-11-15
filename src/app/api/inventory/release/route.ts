export const runtime = "nodejs";

import { studioApi } from "@/db/runtime";
import { jsonError, jsonResult } from "@/lib/api";
import { releasePendingQuantity } from "@/services/inventory-service";

export async function POST(request: Request) {
  return studioApi(async (db, ownerId) => {
    const body = (await request.json().catch(() => null)) as {
      greenBeanLotId?: string;
      locationId?: string;
      quantityGrams?: number;
      idempotencyKey?: string;
    } | null;
    if (
      !body?.greenBeanLotId ||
      !body.locationId ||
      !body.idempotencyKey ||
      !Number.isInteger(body.quantityGrams)
    ) {
      return jsonError("INVALID_INPUT", "缺少必填字段");
    }
    return jsonResult(
      releasePendingQuantity(db, {
        greenBeanLotId: body.greenBeanLotId,
        locationId: body.locationId,
        quantityGrams: body.quantityGrams!,
        idempotencyKey: body.idempotencyKey,
      }, ownerId),
    );

  });
}

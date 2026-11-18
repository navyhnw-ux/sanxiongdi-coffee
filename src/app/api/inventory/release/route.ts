export const runtime = "nodejs";

import { studioLedgerWrite } from "@/db/runtime";
import { jsonError } from "@/lib/api";
import { releasePendingQuantity } from "@/services/inventory-service";

export async function POST(request: Request) {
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
  return studioLedgerWrite(
    "release_green_quality",
    () => ({
      greenBeanLotId: body.greenBeanLotId,
      locationId: body.locationId,
      quantityGrams: body.quantityGrams,
      idempotencyKey: body.idempotencyKey,
    }),
    (db, ownerId) =>
      releasePendingQuantity(
        db,
        {
          greenBeanLotId: body.greenBeanLotId!,
          locationId: body.locationId!,
          quantityGrams: body.quantityGrams!,
          idempotencyKey: body.idempotencyKey!,
        },
        ownerId,
      ),
  );
}

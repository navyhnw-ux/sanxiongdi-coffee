import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import { listShipments, postShipment } from "@/services/commerce-service";

export const runtime = "nodejs";

export async function GET() {
  return studioApiRead(async (db, ownerId) => {
    return jsonOk(listShipments(db, ownerId));

  });
}

export async function POST(req: Request) {
  return studioApi(async (db, ownerId) => {
    const body = (await req.json()) as {
      orderId?: string;
      lines?: Array<{
        orderItemId: string;
        finishedLotId: string;
        reservationId: string;
        quantityBags: number;
      }>;
      idempotencyKey?: string;
      notes?: string | null;
      isDemo?: boolean;
    };
    if (!body.orderId || !body.lines?.length || !body.idempotencyKey) {
      return jsonError("INVALID_INPUT", "出库参数不完整");
    }
    return jsonResult(
      postShipment(db, {
        orderId: body.orderId,
        lines: body.lines,
        idempotencyKey: body.idempotencyKey,
        notes: body.notes,
        isDemo: body.isDemo,
      }, ownerId),
      201,
    );

  });
}

import { studioApiRead, studioLedgerWrite } from "@/db/runtime";
import { jsonError, jsonOk } from "@/lib/api";
import { listShipments, postShipment } from "@/services/commerce-service";

export const runtime = "nodejs";

export async function GET() {
  return studioApiRead(async (db, ownerId) => {
    return jsonOk(listShipments(db, ownerId));

  });
}

export async function POST(req: Request) {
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
  const input = {
    orderId: body.orderId,
    lines: body.lines,
    idempotencyKey: body.idempotencyKey,
    notes: body.notes ?? null,
    isDemo: body.isDemo ?? false,
  };
  return studioLedgerWrite("counter_ship", () => input, (db, ownerId) => postShipment(db, input, ownerId), 201);
}

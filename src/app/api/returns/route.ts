import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import {
  listReturns,
  receiveReturnPendingQc,
} from "@/services/commerce-service";

export const runtime = "nodejs";

export async function GET() {
  return studioApiRead(async (db, ownerId) => {
    return jsonOk(listReturns(db, ownerId));

  });
}

export async function POST(req: Request) {
  return studioApi(async (db, ownerId) => {
    const body = (await req.json()) as {
      orderId?: string | null;
      shipmentId?: string | null;
      lines?: Array<{ finishedLotId: string; quantityBags: number }>;
      idempotencyKey?: string;
      notes?: string | null;
      isDemo?: boolean;
    };
    if (!body.lines?.length || !body.idempotencyKey) {
      return jsonError("INVALID_INPUT", "退货参数不完整");
    }
    return jsonResult(
      receiveReturnPendingQc(db, {
        orderId: body.orderId,
        shipmentId: body.shipmentId,
        lines: body.lines,
        idempotencyKey: body.idempotencyKey,
        notes: body.notes,
        isDemo: body.isDemo,
      }, ownerId),
      201,
    );

  });
}

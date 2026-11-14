import { getDb } from "@/db/client";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import {
  listReturns,
  receiveReturnPendingQc,
} from "@/services/commerce-service";

export const runtime = "nodejs";

export async function GET() {
  return jsonOk(listReturns(getDb()));
}

export async function POST(req: Request) {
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
    receiveReturnPendingQc(getDb(), {
      orderId: body.orderId,
      shipmentId: body.shipmentId,
      lines: body.lines,
      idempotencyKey: body.idempotencyKey,
      notes: body.notes,
      isDemo: body.isDemo,
    }),
    201,
  );
}

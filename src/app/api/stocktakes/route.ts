import { getDb } from "@/db/client";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import {
  createFinishedGoodsStocktakeDraft,
  listStocktakes,
} from "@/services/stocktake-service";

export const runtime = "nodejs";

export async function GET() {
  return jsonOk(listStocktakes(getDb()));
}

export async function POST(req: Request) {
  const body = (await req.json()) as {
    lines?: Array<{
      finishedLotId: string;
      countedQty: number;
      reason?: string | null;
    }>;
    notes?: string | null;
    isDemo?: boolean;
  };
  if (!body.lines?.length) {
    return jsonError("INVALID_INPUT", "盘点行必填");
  }
  return jsonResult(
    createFinishedGoodsStocktakeDraft(getDb(), {
      lines: body.lines,
      notes: body.notes,
      isDemo: body.isDemo,
    }),
    201,
  );
}

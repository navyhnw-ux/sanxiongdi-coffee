import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import {
  createFinishedGoodsStocktakeDraft,
  listStocktakes,
} from "@/services/stocktake-service";

export const runtime = "nodejs";

export async function GET() {
  return studioApiRead(async (db, ownerId) => {
    return jsonOk(listStocktakes(db, ownerId));

  });
}

export async function POST(req: Request) {
  return studioApi(async (db, ownerId) => {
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
      createFinishedGoodsStocktakeDraft(db, {
        lines: body.lines,
        notes: body.notes,
        isDemo: body.isDemo,
      }, ownerId),
      201,
    );

  });
}

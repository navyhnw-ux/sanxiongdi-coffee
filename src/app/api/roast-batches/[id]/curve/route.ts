export const runtime = "nodejs";

import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonOk } from "@/lib/api";
import {
  getLatestCurveRun,
  listCurveRunsForBatch,
} from "@/services/curve-service";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  return studioApiRead(async (db, ownerId) => {
    const { id } = await params;
    const url = new URL(request.url);
    if (url.searchParams.get("latest") === "1") {
      return jsonOk(getLatestCurveRun(db, id, ownerId));
    }
    return jsonOk(listCurveRunsForBatch(db, id, ownerId));

  });
}

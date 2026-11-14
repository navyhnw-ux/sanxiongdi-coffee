export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonOk } from "@/lib/api";
import {
  getLatestCurveRun,
  listCurveRunsForBatch,
} from "@/services/curve-service";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;
  const url = new URL(request.url);
  if (url.searchParams.get("latest") === "1") {
    return jsonOk(getLatestCurveRun(getDb(), id));
  }
  return jsonOk(listCurveRunsForBatch(getDb(), id));
}

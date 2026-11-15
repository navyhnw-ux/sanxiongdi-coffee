export const runtime = "nodejs";

import { studioApi } from "@/db/runtime";
import { jsonError, jsonResult } from "@/lib/api";
import { compareRoastBatches } from "@/services/cupping-service";

export async function POST(request: Request) {
  return studioApi(async (db, ownerId) => {
    const body = (await request.json().catch(() => null)) as {
      batchIds?: string[];
    } | null;
    if (!body?.batchIds?.length) {
      return jsonError("INVALID_INPUT", "batchIds 必填");
    }
    return jsonResult(compareRoastBatches(db, body.batchIds, ownerId));

  });
}

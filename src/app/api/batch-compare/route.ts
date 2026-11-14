export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonError, jsonResult } from "@/lib/api";
import { compareRoastBatches } from "@/services/cupping-service";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    batchIds?: string[];
  } | null;
  if (!body?.batchIds?.length) {
    return jsonError("INVALID_INPUT", "batchIds 必填");
  }
  return jsonResult(compareRoastBatches(getDb(), body.batchIds));
}

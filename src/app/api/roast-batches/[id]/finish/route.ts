export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonResult } from "@/lib/api";
import { finishRoastBatch } from "@/services/roast-service";

type Params = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Params) {
  const { id } = await params;
  return jsonResult(finishRoastBatch(getDb(), id));
}

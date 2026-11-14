export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonResult } from "@/lib/api";
import { getRoastBatchDetail } from "@/services/roast-service";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  return jsonResult(getRoastBatchDetail(getDb(), id));
}

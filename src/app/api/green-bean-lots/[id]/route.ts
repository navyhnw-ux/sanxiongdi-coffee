export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonResult } from "@/lib/api";
import { getGreenLotDetail } from "@/services/catalog-service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return jsonResult(getGreenLotDetail(getDb(), id));
}

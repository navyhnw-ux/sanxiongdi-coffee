export const runtime = "nodejs";

import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonResult } from "@/lib/api";
import { getRoastBatchDetail } from "@/services/roast-service";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  return studioApiRead(async (db, ownerId) => {
    const { id } = await params;
    return jsonResult(getRoastBatchDetail(db, id, ownerId));

  });
}

export const runtime = "nodejs";

import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonResult } from "@/lib/api";
import { getGreenLotDetail } from "@/services/catalog-service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return studioApiRead(async (db, ownerId) => {
    const { id } = await context.params;
    return jsonResult(getGreenLotDetail(db, id, ownerId));

  });
}

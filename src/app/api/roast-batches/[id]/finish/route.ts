export const runtime = "nodejs";

import { studioApi } from "@/db/runtime";
import { jsonResult } from "@/lib/api";
import { finishRoastBatch } from "@/services/roast-service";

type Params = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Params) {
  return studioApi(async (db, ownerId) => {
    const { id } = await params;
    return jsonResult(finishRoastBatch(db, id, ownerId));

  });
}

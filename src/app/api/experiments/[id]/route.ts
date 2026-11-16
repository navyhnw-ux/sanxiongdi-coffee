export const runtime = "nodejs";

import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonError, jsonOk } from "@/lib/api";
import { getExperimentDetail } from "@/services/experiment-service";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  return studioApiRead(async (db, ownerId) => {
    const { id } = await ctx.params;
    const detail = getExperimentDetail(db, id, ownerId);
    if (!detail) return jsonError("NOT_FOUND", "找不到实验", 404);
    return jsonOk(detail);

  });
}

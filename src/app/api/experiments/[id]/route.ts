export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonError, jsonOk } from "@/lib/api";
import { getExperimentDetail } from "@/services/experiment-service";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const detail = getExperimentDetail(getDb(), id);
  if (!detail) return jsonError("NOT_FOUND", "找不到实验", 404);
  return jsonOk(detail);
}

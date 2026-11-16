export const runtime = "nodejs";

import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import {
  getCuppingSessionDetail,
  saveCuppingDraft,
} from "@/services/cupping-service";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  return studioApiRead(async (db, ownerId) => {
    const { id } = await ctx.params;
    const detail = getCuppingSessionDetail(db, id, ownerId);
    if (!detail) return jsonError("NOT_FOUND", "找不到杯测会话", 404);
    return jsonOk(detail);

  });
}

export async function PATCH(request: Request, ctx: Ctx) {
  return studioApi(async (db, ownerId) => {
    const { id } = await ctx.params;
    const body = (await request.json().catch(() => null)) as {
      cupperName?: string | null;
      roastDays?: number | null;
      brewNotes?: string | null;
      scores?: Array<{ attributeKey: string; score: number }>;
      observations?: Array<{ kind?: string; label: string; note?: string | null }>;
    } | null;

    if (!body?.scores) {
      return jsonError("INVALID_INPUT", "scores 必填");
    }

    return jsonResult(
      saveCuppingDraft(db, {
        sessionId: id,
        cupperName: body.cupperName,
        roastDays: body.roastDays,
        brewNotes: body.brewNotes,
        scores: body.scores,
        observations: body.observations,
      }, ownerId),
    );

  });
}

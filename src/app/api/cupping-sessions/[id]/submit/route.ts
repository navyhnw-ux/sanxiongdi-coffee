export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonError, jsonResult } from "@/lib/api";
import type { CuppingQualityDecision } from "@/domain/cupping";
import { submitCuppingSession } from "@/services/cupping-service";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = (await request.json().catch(() => null)) as {
    qualityDecision?: CuppingQualityDecision;
    confirmInventoryQualityChange?: boolean;
  } | null;

  if (!body?.qualityDecision) {
    return jsonError("INVALID_INPUT", "qualityDecision 必填");
  }

  return jsonResult(
    submitCuppingSession(getDb(), {
      sessionId: id,
      qualityDecision: body.qualityDecision,
      confirmInventoryQualityChange: Boolean(
        body.confirmInventoryQualityChange,
      ),
    }),
  );
}

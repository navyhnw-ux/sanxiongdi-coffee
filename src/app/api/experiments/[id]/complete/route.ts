export const runtime = "nodejs";

import { studioApi } from "@/db/runtime";
import { jsonError, jsonResult } from "@/lib/api";
import { completeExperiment } from "@/services/experiment-service";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Ctx) {
  return studioApi(async (db, ownerId) => {
    const { id } = await ctx.params;
    const body = (await request.json().catch(() => null)) as {
      summary?: string;
      outcome?: string | null;
      controlCuppingSessionId?: string | null;
      treatmentCuppingSessionId?: string | null;
      counterexamples?: Array<{
        summary: string;
        roastBatchId?: string | null;
      }>;
    } | null;

    if (!body?.summary) {
      return jsonError("INVALID_INPUT", "summary 必填");
    }

    return jsonResult(
      completeExperiment(db, {
        experimentId: id,
        summary: body.summary,
        outcome: body.outcome,
        controlCuppingSessionId: body.controlCuppingSessionId,
        treatmentCuppingSessionId: body.treatmentCuppingSessionId,
        counterexamples: body.counterexamples,
      }, ownerId),
    );

  });
}

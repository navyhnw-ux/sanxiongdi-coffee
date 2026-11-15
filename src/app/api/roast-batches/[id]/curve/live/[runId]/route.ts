export const runtime = "nodejs";

import { studioApi } from "@/db/runtime";
import type { RoastEvent, RoastSample } from "@/domain/types";
import { jsonError, jsonResult } from "@/lib/api";
import { appendLiveCurveSamples } from "@/services/curve-service";

type Params = { params: Promise<{ id: string; runId: string }> };

export async function POST(request: Request, { params }: Params) {
  return studioApi(async (db, ownerId) => {
    const { runId } = await params;
    const body = (await request.json().catch(() => null)) as {
      samples?: RoastSample[];
      events?: RoastEvent[];
      rawLines?: string[];
      finalize?: boolean;
    } | null;

    if (!body?.samples?.length && !body?.finalize) {
      return jsonError("INVALID_INPUT", "samples 或 finalize 至少提供一项");
    }

    return jsonResult(
      appendLiveCurveSamples(db, {
        runId,
        samples: body.samples ?? [],
        events: body.events,
        rawLines: body.rawLines,
        finalize: body.finalize,
      }, ownerId),
    );

  });
}

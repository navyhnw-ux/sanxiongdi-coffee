export const runtime = "nodejs";

import { studioApi } from "@/db/runtime";
import { jsonError, jsonResult } from "@/lib/api";
import { startLiveCurveRecording } from "@/services/curve-service";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  return studioApi(async (db, ownerId) => {
    const { id } = await params;
    const body = (await request.json().catch(() => null)) as {
      source?: "hb-tc4-live" | "hb-tc4-simulator";
      variant?: string;
      isDemo?: boolean;
    } | null;

    if (!body?.source || !body.variant) {
      return jsonError("INVALID_INPUT", "source 与 variant 必填");
    }
    if (body.source !== "hb-tc4-live" && body.source !== "hb-tc4-simulator") {
      return jsonError("INVALID_INPUT", "source 仅支持 hb-tc4-live 或 hb-tc4-simulator");
    }

    return jsonResult(
      startLiveCurveRecording(db, {
        roastBatchId: id,
        source: body.source,
        variant: body.variant,
        isDemo: body.isDemo,
      }, ownerId),
      201,
    );

  });
}

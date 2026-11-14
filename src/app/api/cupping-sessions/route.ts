export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import {
  createCuppingSession,
  listCuppingSessions,
} from "@/services/cupping-service";

export async function GET() {
  return jsonOk(listCuppingSessions(getDb()));
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    roastedLotId?: string;
    templateVersionId?: string;
    cupperName?: string;
    roastDays?: number | null;
    brewNotes?: string | null;
    isDemo?: boolean;
  } | null;

  if (!body?.roastedLotId) {
    return jsonError("INVALID_INPUT", "roastedLotId 必填");
  }

  return jsonResult(
    createCuppingSession(getDb(), {
      roastedLotId: body.roastedLotId,
      templateVersionId: body.templateVersionId,
      cupperName: body.cupperName,
      roastDays: body.roastDays,
      brewNotes: body.brewNotes,
      isDemo: body.isDemo,
    }),
    201,
  );
}

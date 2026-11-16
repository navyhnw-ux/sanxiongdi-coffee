export const runtime = "nodejs";

import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import {
  createCuppingSession,
  listCuppingSessions,
} from "@/services/cupping-service";

export async function GET() {
  return studioApiRead(async (db, ownerId) => {
    return jsonOk(listCuppingSessions(db, ownerId));

  });
}

export async function POST(request: Request) {
  return studioApi(async (db, ownerId) => {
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
      createCuppingSession(db, {
        roastedLotId: body.roastedLotId,
        templateVersionId: body.templateVersionId,
        cupperName: body.cupperName,
        roastDays: body.roastDays,
        brewNotes: body.brewNotes,
        isDemo: body.isDemo,
      }, ownerId),
      201,
    );

  });
}

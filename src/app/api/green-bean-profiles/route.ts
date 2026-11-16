export const runtime = "nodejs";

import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import {
  createGreenBeanProfile,
  listGreenBeanProfiles,
} from "@/services/catalog-service";

export async function GET() {
  return studioApiRead(async (db, ownerId) => {
    return jsonOk(listGreenBeanProfiles(db, ownerId));

  });
}

export async function POST(request: Request) {
  return studioApi(async (db, ownerId) => {
    const body = (await request.json().catch(() => null)) as {
      name?: string;
      originCountry?: string;
      region?: string | null;
      processMethod?: string | null;
      variety?: string | null;
      notes?: string | null;
    } | null;
    if (!body?.name || !body.originCountry) {
      return jsonError("INVALID_INPUT", "name 与 originCountry 必填");
    }
    return jsonResult(
      createGreenBeanProfile(db, {
        name: body.name,
        originCountry: body.originCountry,
        region: body.region,
        processMethod: body.processMethod,
        variety: body.variety,
        notes: body.notes,
      }, ownerId),
      201,
    );

  });
}

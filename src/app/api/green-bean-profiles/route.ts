export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import {
  createGreenBeanProfile,
  listGreenBeanProfiles,
} from "@/services/catalog-service";

export async function GET() {
  return jsonOk(listGreenBeanProfiles(getDb()));
}

export async function POST(request: Request) {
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
    createGreenBeanProfile(getDb(), {
      name: body.name,
      originCountry: body.originCountry,
      region: body.region,
      processMethod: body.processMethod,
      variety: body.variety,
      notes: body.notes,
    }),
    201,
  );
}

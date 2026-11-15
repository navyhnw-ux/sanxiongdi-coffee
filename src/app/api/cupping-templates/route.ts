export const runtime = "nodejs";

import { studioApi } from "@/db/runtime";
import { jsonOk } from "@/lib/api";
import { listActiveTemplateVersions } from "@/services/cupping-service";

export async function GET() {
  return studioApi(async (db, ownerId) => {
    return jsonOk(listActiveTemplateVersions(db, ownerId));

  });
}

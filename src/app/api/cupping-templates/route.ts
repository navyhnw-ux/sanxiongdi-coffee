export const runtime = "nodejs";

import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonOk } from "@/lib/api";
import { listActiveTemplateVersions } from "@/services/cupping-service";

export async function GET() {
  return studioApiRead(async (db, ownerId) => {
    return jsonOk(listActiveTemplateVersions(db, ownerId));

  });
}

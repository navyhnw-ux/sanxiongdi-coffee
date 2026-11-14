export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonOk } from "@/lib/api";
import { listActiveTemplateVersions } from "@/services/cupping-service";

export async function GET() {
  return jsonOk(listActiveTemplateVersions(getDb()));
}

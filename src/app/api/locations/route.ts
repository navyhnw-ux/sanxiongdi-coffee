export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonOk } from "@/lib/api";
import { listLocations } from "@/services/catalog-service";

export async function GET() {
  return jsonOk(listLocations(getDb()));
}

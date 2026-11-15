export const runtime = "nodejs";

import { studioApi } from "@/db/runtime";
import { jsonOk } from "@/lib/api";
import { listLocations } from "@/services/catalog-service";

export async function GET() {
  return studioApi(async (db, ownerId) => {
    return jsonOk(listLocations(db, ownerId));

  });
}

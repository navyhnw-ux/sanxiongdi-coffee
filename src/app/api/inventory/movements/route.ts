export const runtime = "nodejs";

import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonOk } from "@/lib/api";
import { listMovements } from "@/services/inventory-service";

export async function GET() {
  return studioApiRead(async (db, ownerId) => {
    return jsonOk(listMovements(db, ownerId, 100));

  });
}

export const runtime = "nodejs";

import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonOk } from "@/lib/api";
import { listMachines } from "@/services/roast-service";

export async function GET() {
  return studioApiRead(async (db, ownerId) => {
    return jsonOk(listMachines(db, ownerId));

  });
}

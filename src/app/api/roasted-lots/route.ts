export const runtime = "nodejs";

import { studioApiRead } from "@/db/runtime";
import { jsonOk } from "@/lib/api";
import { listRoastedLotsForCupping } from "@/services/cupping-service";

export async function GET() {
  return studioApiRead(async (db, ownerId) => {
    return jsonOk(listRoastedLotsForCupping(db, ownerId));

  });
}

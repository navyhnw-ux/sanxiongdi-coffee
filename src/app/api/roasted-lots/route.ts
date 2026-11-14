export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonOk } from "@/lib/api";
import { listRoastedLotsForCupping } from "@/services/cupping-service";

export async function GET() {
  return jsonOk(listRoastedLotsForCupping(getDb()));
}

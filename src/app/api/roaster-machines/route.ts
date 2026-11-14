export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonOk } from "@/lib/api";
import { listMachines } from "@/services/roast-service";

export async function GET() {
  return jsonOk(listMachines(getDb()));
}

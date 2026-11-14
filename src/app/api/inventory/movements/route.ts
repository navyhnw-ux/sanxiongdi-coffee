export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonOk } from "@/lib/api";
import { listMovements } from "@/services/inventory-service";

export async function GET() {
  return jsonOk(listMovements(getDb(), undefined, 100));
}

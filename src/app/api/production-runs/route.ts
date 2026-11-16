import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonOk } from "@/lib/api";
import {
  listProductionRuns,
  type ProductionRunType,
} from "@/services/production-service";

export const runtime = "nodejs";

export async function GET(req: Request) {
  return studioApiRead(async (db, ownerId) => {
    const type = new URL(req.url).searchParams.get("type") as
      | ProductionRunType
      | null;
    return jsonOk(
      listProductionRuns(db, ownerId, type ?? undefined),
    );

  });
}

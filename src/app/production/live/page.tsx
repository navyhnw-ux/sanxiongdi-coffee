import { withStudioDb } from "@/db/runtime";
import { FloorMode } from "@/components/roast/floor-mode";
import { listRoastBatches } from "@/services/roast-service";

export const runtime = "nodejs";

export default async function LiveFloorPage() {
  return withStudioDb(async (db, ownerId) => {
    const batches = listRoastBatches(db, ownerId)
      .filter((b) =>
        ["roasting", "ready", "awaiting_review", "draft"].includes(b.status),
      )
      .map((b) => ({
        id: b.id,
        batchCode: b.batchCode,
        status: b.status,
        operatorName: b.operatorName,
        createdAt: b.createdAt,
      }));
    return <FloorMode initialBatches={batches} />;
  });
}

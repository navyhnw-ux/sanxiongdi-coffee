import { withStudioDb } from "@/db/runtime";
import { listRoastBatches } from "@/services/roast-service";
import { CurveOverlayPanel } from "@/components/curve/curve-overlay-panel";

export const runtime = "nodejs";

export default async function CurveComparePage() {
  return withStudioDb(async (db, ownerId) => {
    const batches = listRoastBatches(db, ownerId).map((b) => ({
      id: b.id,
      batchCode: b.batchCode,
      status: b.status,
    }));

    return (
      <div className="px-4 py-5 md:px-6">
        <CurveOverlayPanel batches={batches} />
      </div>
    );
  });
}

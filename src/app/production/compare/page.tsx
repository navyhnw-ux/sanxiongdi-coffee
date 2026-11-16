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
      isDemo: Boolean((b as { isDemo?: boolean }).isDemo),
    }));

    return <CurveOverlayPanel batches={batches} />;
  });
}

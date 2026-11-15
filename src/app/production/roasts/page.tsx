import { withStudioDb } from "@/db/runtime";
import { RoastBatchList } from "@/components/roast/roast-batch-list";
import { listRoastBatches } from "@/services/roast-service";

export const runtime = "nodejs";

export default async function RoastsPage() {
  return withStudioDb(async (db, ownerId) => {
    const batches = listRoastBatches(db, ownerId);
    return <RoastBatchList batches={batches} />;

  });
}

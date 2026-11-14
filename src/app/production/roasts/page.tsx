import { getDb } from "@/db/client";
import { RoastBatchList } from "@/components/roast/roast-batch-list";
import { listRoastBatches } from "@/services/roast-service";

export const runtime = "nodejs";

export default function RoastsPage() {
  const batches = listRoastBatches(getDb());
  return <RoastBatchList batches={batches} />;
}

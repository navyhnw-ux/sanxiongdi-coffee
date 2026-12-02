import { notFound } from "next/navigation";
import { RoastBatchDetailView } from "@/components/roast/roast-batch-detail";
import { withStudioDb } from "@/db/runtime";
import { loadCurveReplay } from "@/lib/load-efficiency";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { listGreenLotsWithBalances } from "@/services/catalog-service";
import { getRoastBatchDetail, listRoastBatches } from "@/services/roast-service";

export const runtime = "nodejs";

export default async function TabletRoastDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return withStudioDb(async (db, ownerId) => {
    const { id } = await params;
    const result = getRoastBatchDetail(db, id, ownerId);
    if (!result.ok) notFound();
    const lots = listGreenLotsWithBalances(db, ownerId);
    const lotLabels = Object.fromEntries(lots.map((lot) => [lot.id, `${lot.profileName} · ${lot.supplierLotCode}`]));
    const peers = listRoastBatches(db, ownerId)
      .filter((batch) => batch.id !== id)
      .slice(0, 40)
      .map((batch) => ({ id: batch.id, batchCode: batch.batchCode }));
    return (
      <RoastBatchDetailView
        initial={result.value}
        lotLabels={lotLabels}
        peers={peers}
        curve={loadCurveReplay(db, id, ownerId)}
        cancelAvailable={isSupabaseConfigured()}
        tabletMode
      />
    );
  });
}

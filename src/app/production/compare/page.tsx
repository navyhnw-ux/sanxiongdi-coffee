import { withStudioDb } from "@/db/runtime";
import { listRoastBatches } from "@/services/roast-service";
import { CurveOverlayPanel } from "@/components/curve/curve-overlay-panel";

export const runtime = "nodejs";

type Props = { searchParams: Promise<{ ids?: string }> };

export default async function CurveComparePage({ searchParams }: Props) {
  const params = await searchParams;
  const initialSelected = (params.ids ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  return withStudioDb(async (db, ownerId) => {
    const batches = listRoastBatches(db, ownerId).map((b) => ({
      id: b.id,
      batchCode: b.batchCode,
      status: b.status,
      isDemo: Boolean((b as { isDemo?: boolean }).isDemo),
    }));

    return (
      <CurveOverlayPanel batches={batches} initialSelected={initialSelected} />
    );
  });
}

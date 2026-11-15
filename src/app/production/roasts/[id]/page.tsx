import { notFound } from "next/navigation";
import { withStudioDb } from "@/db/runtime";
import { RoastBatchDetailView } from "@/components/roast/roast-batch-detail";
import { getRoastBatchDetail } from "@/services/roast-service";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export default async function RoastDetailPage({ params }: Params) {
  return withStudioDb(async (db, ownerId) => {
    const { id } = await params;
    const result = getRoastBatchDetail(db, id, ownerId);
    if (!result.ok) notFound();

    return <RoastBatchDetailView initial={result.value} />;
  });
}

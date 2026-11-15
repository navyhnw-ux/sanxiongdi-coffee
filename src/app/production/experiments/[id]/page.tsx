import { notFound } from "next/navigation";
import { withStudioDb } from "@/db/runtime";
import { getExperimentDetail } from "@/services/experiment-service";
import { ExperimentDetailView } from "@/components/cupping/experiment-detail";

export const runtime = "nodejs";

type Props = { params: Promise<{ id: string }> };

export default async function ExperimentDetailPage({ params }: Props) {
  return withStudioDb(async (db, ownerId) => {
    const { id } = await params;
    const detail = getExperimentDetail(db, id, ownerId);
    if (!detail) notFound();
    return <ExperimentDetailView initial={detail} />;

  });
}

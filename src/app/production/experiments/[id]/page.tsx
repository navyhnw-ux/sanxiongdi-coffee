import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { getExperimentDetail } from "@/services/experiment-service";
import { ExperimentDetailView } from "@/components/cupping/experiment-detail";

export const runtime = "nodejs";

type Props = { params: Promise<{ id: string }> };

export default async function ExperimentDetailPage({ params }: Props) {
  const { id } = await params;
  const detail = getExperimentDetail(getDb(), id);
  if (!detail) notFound();
  return <ExperimentDetailView initial={detail} />;
}

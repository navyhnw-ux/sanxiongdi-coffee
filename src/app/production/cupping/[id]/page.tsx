import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { getCuppingSessionDetail } from "@/services/cupping-service";
import { CuppingSessionWorkspace } from "@/components/cupping/cupping-session-workspace";

export const runtime = "nodejs";

type Props = { params: Promise<{ id: string }> };

export default async function CuppingDetailPage({ params }: Props) {
  const { id } = await params;
  const detail = getCuppingSessionDetail(getDb(), id);
  if (!detail) notFound();
  return <CuppingSessionWorkspace initial={detail} />;
}

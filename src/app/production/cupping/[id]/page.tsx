import { notFound } from "next/navigation";
import { withStudioDb } from "@/db/runtime";
import { getCuppingSessionDetail } from "@/services/cupping-service";
import { CuppingSessionWorkspace } from "@/components/cupping/cupping-session-workspace";

export const runtime = "nodejs";

type Props = { params: Promise<{ id: string }> };

export default async function CuppingDetailPage({ params }: Props) {
  return withStudioDb(async (db, ownerId) => {
    const { id } = await params;
    const detail = getCuppingSessionDetail(db, id, ownerId);
    if (!detail) notFound();
    return <CuppingSessionWorkspace initial={detail} />;

  });
}

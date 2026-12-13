import { studioLedgerWrite } from "@/db/runtime";
import { jsonError } from "@/lib/api";
import { isSameOriginMutation } from "@/lib/same-origin";
import { releaseFinishedLotQuality } from "@/services/commerce-service";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOriginMutation(request)) return jsonError("FORBIDDEN", "请求来源无效。", 403);
  const { id } = await params;
  return studioLedgerWrite(
    "release_finished_quality",
    () => ({ finishedLotId: id }),
    (db, ownerId) => releaseFinishedLotQuality(db, id, ownerId),
  );
}

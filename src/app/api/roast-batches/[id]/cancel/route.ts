export const runtime = "nodejs";

import { studioApi } from "@/db/runtime";
import { jsonResult } from "@/lib/api";
import { assertTrustedCancel } from "@/lib/trusted-write";
import { cancelRoastBatch } from "@/services/roast-service";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  return studioApi(async (db, ownerId) => {
    const { id } = await params;
    await assertTrustedCancel();
    const body = (await request.json().catch(() => null)) as {
      reason?: string | null;
    } | null;
    return jsonResult(
      cancelRoastBatch(
        db,
        { batchId: id, reason: body?.reason ?? null },
        ownerId,
      ),
    );
  });
}

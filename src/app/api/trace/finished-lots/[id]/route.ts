import { studioApiRead } from "@/db/runtime";
import { jsonError, jsonOk } from "@/lib/api";
import { traceFinishedLotLineage } from "@/services/trace-service";

export const runtime = "nodejs";

/** 内部工作台只读接口；使用 studioApiRead 的工作室权限校验。 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return studioApiRead(async (db, ownerId) => {
    const { id } = await context.params;
    const chain = traceFinishedLotLineage(db, id, ownerId);
    if (!chain) return jsonError("NOT_FOUND", "找不到成品批次", 404);
    return jsonOk(chain);
  });
}

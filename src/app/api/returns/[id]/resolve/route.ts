import { studioApi } from "@/db/runtime";
import { jsonError, jsonResult } from "@/lib/api";
import { resolveReturnQc } from "@/services/commerce-service";

export const runtime = "nodejs";

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return studioApi(async (db, ownerId) => {
    const { id } = await ctx.params;
    const body = (await req.json()) as { decision?: "released" | "rejected" };
    if (body.decision !== "released" && body.decision !== "rejected") {
      return jsonError("INVALID_INPUT", "decision 须为 released 或 rejected");
    }
    return jsonResult(
      resolveReturnQc(db, { returnId: id, decision: body.decision }, ownerId),
    );

  });
}

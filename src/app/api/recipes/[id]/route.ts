import { studioApiRecipeRead } from "@/db/runtime";
import { jsonError, jsonOk } from "@/lib/api";
import { getRecipeDetail } from "@/services/recipe-service";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return studioApiRecipeRead(async (db, ownerId) => {
    const { id } = await ctx.params;
    const detail = getRecipeDetail(db, id, ownerId);
    if (!detail) return jsonError("NOT_FOUND", "找不到配方", 404);
    return jsonOk(detail);
  });
}

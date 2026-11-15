import { studioApi } from "@/db/runtime";
import { jsonResult } from "@/lib/api";
import { postStocktake } from "@/services/stocktake-service";

export const runtime = "nodejs";

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return studioApi(async (db, ownerId) => {
    const { id } = await ctx.params;
    return jsonResult(postStocktake(db, id, ownerId));

  });
}

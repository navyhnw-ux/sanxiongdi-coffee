import { getDb } from "@/db/client";
import { jsonResult } from "@/lib/api";
import { publishRecipeVersion } from "@/services/recipe-service";

export const runtime = "nodejs";

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  return jsonResult(publishRecipeVersion(getDb(), id));
}

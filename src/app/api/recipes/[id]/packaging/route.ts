import { z } from "zod";
import { studioApi } from "@/db/runtime";
import { jsonError, jsonResult } from "@/lib/api";
import { createSkuAndPackagingBom, getRecipeDetail } from "@/services/recipe-service";

export const runtime = "nodejs";

const code = z.string().trim().min(1).max(64);
const name = z.string().trim().min(1).max(120);
const packagingInput = z.strictObject({
  recipeVersionId: z.string().min(1),
  skuCode: code,
  skuName: name,
  netWeightGrams: z.number().int().positive().max(100_000),
  materialCode: code,
  materialName: name,
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return studioApi(async (db, ownerId) => {
    const input = packagingInput.safeParse(await request.json().catch(() => null));
    if (!input.success) return jsonError("INVALID_INPUT", "请填写规格、净含量与包材信息。");
    const { id } = await params;
    const detail = getRecipeDetail(db, id, ownerId);
    if (!detail || detail.recipe.isDemo || detail.product.isDemo) {
      return jsonError("NOT_FOUND", "找不到可用配方。", 404);
    }
    const { recipeVersionId, skuCode, skuName, netWeightGrams, materialCode, materialName } = input.data;
    if (!detail.versions.some((version) => version.id === recipeVersionId && version.status === "published")) {
      return jsonError("INVALID_INPUT", "请先发布配方版本。");
    }
    if (db.prepare("SELECT id FROM skus WHERE owner_id = ? AND code = ?").get(ownerId, skuCode)) {
      return jsonError("CONFLICT", "该商品规格编码已存在。", 409);
    }

    return jsonResult(createSkuAndPackagingBom(db, {
      productId: detail.product.id,
      recipeVersionId,
      skuCode,
      skuName,
      netWeightGrams,
      materials: [{ materialCode, materialName, quantityPerBag: 1 }],
    }, ownerId), 201);
  }, { requireRecipeRead: true });
}

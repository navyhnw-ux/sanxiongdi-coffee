import { getDb } from "@/db/client";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import {
  createRecipeWithVersion,
  ensureDemoRecipeCatalog,
  listRecipes,
} from "@/services/recipe-service";
import type { IngredientKind, ProductionMode } from "@/domain/recipe";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const db = getDb();
  const url = new URL(req.url);
  if (url.searchParams.get("ensureDemo") === "1") {
    ensureDemoRecipeCatalog(db);
  }
  return jsonOk(listRecipes(db));
}

export async function POST(req: Request) {
  const body = (await req.json()) as {
    productId?: string;
    productCode?: string;
    productName?: string;
    flavorDirection?: string | null;
    recipeCode?: string;
    recipeName?: string;
    productionMode?: ProductionMode;
    baseWeightGrams?: number;
    ingredients?: Array<{
      displayName: string;
      ingredientKind: IngredientKind;
      targetRatioBps: number;
    }>;
    isDemo?: boolean;
  };

  if (
    !body.recipeCode ||
    !body.recipeName ||
    !body.productionMode ||
    body.baseWeightGrams == null ||
    !body.ingredients?.length
  ) {
    return jsonError("INVALID_INPUT", "配方编码、名称、生产方式、基准重量与原料必填");
  }

  const result = createRecipeWithVersion(getDb(), {
    productId: body.productId,
    productCode: body.productCode,
    productName: body.productName,
    flavorDirection: body.flavorDirection,
    recipeCode: body.recipeCode,
    recipeName: body.recipeName,
    productionMode: body.productionMode,
    baseWeightGrams: body.baseWeightGrams,
    ingredients: body.ingredients,
    isDemo: body.isDemo,
  });
  return jsonResult(result, 201);
}

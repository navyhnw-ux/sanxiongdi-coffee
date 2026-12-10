import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import {
  createRecipeWithVersion,
  ensureDemoRecipeCatalog,
  listRecipes,
} from "@/services/recipe-service";
import type { IngredientKind, ProductionMode } from "@/domain/recipe";

export const runtime = "nodejs";

export async function GET(req: Request) {
  if (new URL(req.url).searchParams.get("ensureDemo") !== "1") {
    return studioApiRead((db, ownerId) => jsonOk(listRecipes(db, ownerId)));
  }
  return studioApi((db, ownerId) => {
    ensureDemoRecipeCatalog(db, ownerId);
    return jsonOk(listRecipes(db, ownerId));
  });
}

export async function POST(req: Request) {
  return studioApi(async (db, ownerId) => {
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

    const result = createRecipeWithVersion(db, {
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
    }, ownerId);
    return jsonResult(result, 201);

  });
}

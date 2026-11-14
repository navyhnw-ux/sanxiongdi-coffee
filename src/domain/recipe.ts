import { err, ok, type Result } from "./result";

/** 生产方式：烘焙前/后拼配、单品、包装 BOM */
export type ProductionMode =
  | "single_origin"
  | "pre_roast_blend"
  | "post_roast_blend"
  | "packaging_bom";

export type RecipeVersionStatus = "draft" | "published" | "archived";

export type IngredientKind = "green_lot" | "roasted_lot" | "component_sku";

export type RecipeIngredientPlanInput = {
  lineNo: number;
  name: string;
  /** 目标比例，万分之一（10000 = 100%） */
  targetRatioBps: number;
  ingredientKind: IngredientKind;
};

export type IngredientPlanLine = RecipeIngredientPlanInput & {
  plannedGrams: number;
};

export type PackagingBomSpec = {
  netWeightGrams: number;
  /** 允许损耗，万分之一 */
  allowedLossBps: number;
  materials: Array<{
    materialCode: string;
    quantityPerBag: number;
    unit: string;
  }>;
};

export type PackagingRequirement = {
  coffeeGramsNeeded: number;
  allowedLossGrams: number;
  materials: Array<{
    materialCode: string;
    quantityNeeded: number;
    unit: string;
  }>;
};

export const DEFAULT_RATIO_TOLERANCE_BPS = 50; // ±0.5%

export function productionModeLabel(mode: ProductionMode): string {
  switch (mode) {
    case "single_origin":
      return "单品";
    case "pre_roast_blend":
      return "烘焙前拼配";
    case "post_roast_blend":
      return "烘焙后拼配";
    case "packaging_bom":
      return "包装 BOM";
    default:
      return mode;
  }
}

export function recipeVersionStatusLabel(status: RecipeVersionStatus): string {
  switch (status) {
    case "draft":
      return "草稿";
    case "published":
      return "已发布";
    case "archived":
      return "已归档";
    default:
      return status;
  }
}

/**
 * 校验配方比例合计是否在容差内（以万分之一计）。
 * 基准重量由调用方另行声明；本函数只校验比例闭合。
 */
export function validateRatioSum(
  ingredients: Array<{ targetRatioBps: number; name?: string }>,
  toleranceBps = DEFAULT_RATIO_TOLERANCE_BPS,
): Result<{ sumBps: number }> {
  if (ingredients.length === 0) {
    return err("INVALID_INPUT", "至少需要一条原料");
  }
  let sum = 0;
  for (const line of ingredients) {
    if (!Number.isInteger(line.targetRatioBps) || line.targetRatioBps <= 0) {
      return err(
        "INVALID_INPUT",
        `原料「${line.name ?? "未命名"}」比例须为正整数（万分之一）`,
      );
    }
    sum += line.targetRatioBps;
  }
  if (Math.abs(sum - 10000) > toleranceBps) {
    return err(
      "INVALID_INPUT",
      `比例合计 ${(sum / 100).toFixed(2)}%，允许误差 ±${(toleranceBps / 100).toFixed(2)}%`,
      { sumBps: sum, toleranceBps },
    );
  }
  return ok({ sumBps: sum });
}

/**
 * 按目标投入重量拆分原料计划。
 * 烘焙前拼配按生豆克数；烘焙后拼配按熟豆克数——调用方须选用正确基准，勿混用。
 */
export function calculateBlendIngredientPlan(
  targetInputGrams: number,
  ingredients: RecipeIngredientPlanInput[],
  toleranceBps = DEFAULT_RATIO_TOLERANCE_BPS,
): Result<IngredientPlanLine[]> {
  if (!Number.isInteger(targetInputGrams) || targetInputGrams <= 0) {
    return err("INVALID_INPUT", "目标投入重量须为正整数克");
  }
  const ratio = validateRatioSum(ingredients, toleranceBps);
  if (!ratio.ok) return ratio;

  const lines: IngredientPlanLine[] = [];
  let allocated = 0;
  for (let i = 0; i < ingredients.length; i++) {
    const ing = ingredients[i]!;
    const isLast = i === ingredients.length - 1;
    const planned = isLast
      ? targetInputGrams - allocated
      : Math.round((targetInputGrams * ing.targetRatioBps) / 10000);
    if (planned <= 0) {
      return err("INVALID_INPUT", `原料「${ing.name}」计划用量无效`);
    }
    allocated += planned;
    lines.push({ ...ing, plannedGrams: planned });
  }
  return ok(lines);
}

/** 烘焙后拼配成本：投入熟豆数量 × 单位成本，分母不含理论损耗。 */
export function calculatePostRoastBlendCost(
  inputs: Array<{ quantityGrams: number; unitCostPerGramMinor: number }>,
): Result<{ totalCostMinor: number; unitCostPerGramMinor: number }> {
  if (inputs.length === 0) {
    return err("INVALID_INPUT", "至少一条拼配投入");
  }
  let totalGrams = 0;
  let totalCost = 0;
  for (const row of inputs) {
    if (!Number.isInteger(row.quantityGrams) || row.quantityGrams <= 0) {
      return err("INVALID_INPUT", "投入克数须为正整数");
    }
    if (
      !Number.isInteger(row.unitCostPerGramMinor) ||
      row.unitCostPerGramMinor < 0
    ) {
      return err("INVALID_INPUT", "单位成本无效");
    }
    totalGrams += row.quantityGrams;
    totalCost += row.quantityGrams * row.unitCostPerGramMinor;
  }
  const unit = Math.round(totalCost / totalGrams);
  return ok({ totalCostMinor: totalCost, unitCostPerGramMinor: unit });
}

/**
 * 包装需求：按合格袋数 × 净含量计算散豆；损耗按允许上限另列，不并入理论需求。
 */
export function calculatePackagingRequirement(
  targetBags: number,
  bom: PackagingBomSpec,
): Result<PackagingRequirement> {
  if (!Number.isInteger(targetBags) || targetBags <= 0) {
    return err("INVALID_INPUT", "目标袋数须为正整数");
  }
  if (!Number.isInteger(bom.netWeightGrams) || bom.netWeightGrams <= 0) {
    return err("INVALID_INPUT", "每袋净含量须为正整数克");
  }
  if (!Number.isInteger(bom.allowedLossBps) || bom.allowedLossBps < 0) {
    return err("INVALID_INPUT", "允许损耗无效");
  }
  const coffeeGramsNeeded = targetBags * bom.netWeightGrams;
  const allowedLossGrams = Math.floor(
    (coffeeGramsNeeded * bom.allowedLossBps) / 10000,
  );
  const materials: PackagingRequirement["materials"] = [];
  for (const m of bom.materials) {
    if (!Number.isFinite(m.quantityPerBag) || m.quantityPerBag <= 0) {
      return err("INVALID_INPUT", `包材「${m.materialCode}」单袋用量无效`);
    }
    materials.push({
      materialCode: m.materialCode,
      quantityNeeded: targetBags * m.quantityPerBag,
      unit: m.unit,
    });
  }
  return ok({ coffeeGramsNeeded, allowedLossGrams, materials });
}

/** 已发布且被生产引用的版本不可改写。 */
export function assertRecipeVersionMutable(input: {
  status: RecipeVersionStatus;
  productionReferenceCount: number;
}): Result<true> {
  if (input.status === "published" && input.productionReferenceCount > 0) {
    return err("CONFLICT", "已发布且被生产引用的配方版本不可修改，请新建版本");
  }
  if (input.status === "archived") {
    return err("CONFLICT", "已归档版本不可修改");
  }
  return ok(true);
}

/**
 * 单位成本：分母为实际合格产出（克或袋换算克），不是理论产出。
 */
export function allocateUnitCostToGoodOutput(input: {
  totalCostMinor: number;
  goodOutputGrams: number;
}): Result<{ unitCostPerGramMinor: number }> {
  if (!Number.isInteger(input.totalCostMinor) || input.totalCostMinor < 0) {
    return err("INVALID_INPUT", "总成本无效");
  }
  if (!Number.isInteger(input.goodOutputGrams) || input.goodOutputGrams <= 0) {
    return err("INVALID_INPUT", "合格产出须为正整数克");
  }
  return ok({
    unitCostPerGramMinor: Math.round(
      input.totalCostMinor / input.goodOutputGrams,
    ),
  });
}

import type { QualityTone } from "@/components/ui/status-badge";
import type {
  ProductionMode,
  RecipeVersionStatus,
} from "@/domain/recipe";
import {
  productionModeLabel,
  recipeVersionStatusLabel,
} from "@/domain/recipe";

export const RECIPE_VERSION_STATUS_LABEL: Record<RecipeVersionStatus, string> =
  {
    draft: recipeVersionStatusLabel("draft"),
    published: recipeVersionStatusLabel("published"),
    archived: recipeVersionStatusLabel("archived"),
  };

export const PRODUCTION_MODE_LABEL: Record<ProductionMode, string> = {
  single_origin: productionModeLabel("single_origin"),
  pre_roast_blend: productionModeLabel("pre_roast_blend"),
  post_roast_blend: productionModeLabel("post_roast_blend"),
  packaging_bom: productionModeLabel("packaging_bom"),
};

export type ProductionRunStatus = "draft" | "completed" | "cancelled";

export const PRODUCTION_RUN_STATUS_LABEL: Record<ProductionRunStatus, string> =
  {
    draft: "草稿",
    completed: "已完成",
    cancelled: "已取消",
  };

export const PRODUCTION_RUN_TYPE_LABEL: Record<string, string> = {
  blend_pre: "烘焙前拼配",
  blend_post: "烘焙后拼配",
  packaging: "包装",
};

export function recipeVersionStatusTone(
  status: RecipeVersionStatus,
): QualityTone {
  switch (status) {
    case "published":
      return "ok";
    case "draft":
      return "warning";
    case "archived":
      return "neutral";
    default:
      return "neutral";
  }
}

export function productionRunStatusTone(
  status: ProductionRunStatus,
): QualityTone {
  switch (status) {
    case "completed":
      return "ok";
    case "draft":
      return "warning";
    case "cancelled":
      return "danger";
    default:
      return "neutral";
  }
}

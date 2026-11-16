import type { StudioRole } from "@/lib/studio-roles";
import {
  canEditRecipes,
  canManageMembers,
  canReadRecipeDetails,
  canWriteBusiness,
} from "@/lib/studio-roles";

/** 写接口逻辑键（与 API 路由对应，供矩阵测试） */
export const WRITE_API_KEYS = [
  "goods_receipt_post",
  "goods_receipt_reverse",
  "inventory_release",
  "roast_issue",
  "roast_return",
  "finish_roast",
  "blend_post",
  "packaging_post",
  "order_reserve",
  "shipment_post",
  "return_qc",
  "stocktake_post",
  "members_invite",
  "recipe_publish",
] as const;

export type WriteApiKey = (typeof WRITE_API_KEYS)[number];

export type AccessDecision = "allow" | "deny";

export function decideWriteApiAccess(
  role: StudioRole,
  api: WriteApiKey,
): AccessDecision {
  if (api === "members_invite") {
    return canManageMembers(role) ? "allow" : "deny";
  }
  if (api === "recipe_publish") {
    return canEditRecipes(role) ? "allow" : "deny";
  }
  return canWriteBusiness(role) ? "allow" : "deny";
}

export function decideRecipeReadAccess(role: StudioRole): AccessDecision {
  return canReadRecipeDetails(role) ? "allow" : "deny";
}

/** RLS 策略期望：viewer 不可读配方明细表 */
export const RECIPE_DETAIL_TABLES = [
  "recipe_versions",
  "recipe_ingredients",
  "packaging_bom_lines",
] as const;

export function expectedRecipeRlsAllowsViewerSelect(): boolean {
  return false;
}

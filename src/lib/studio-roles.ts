export type StudioRole = "owner" | "manager" | "roaster" | "sales" | "viewer";

export const ROLE_LABEL: Record<StudioRole, string> = {
  owner: "老板",
  manager: "管理",
  roaster: "烘豆师",
  sales: "销售员",
  viewer: "只读",
};

/** 角色含义一句话，供成员页说明。 */
export const ROLE_BLURB: Record<StudioRole, string> = {
  owner: "工作室全部权限，含成员与计费",
  manager: "日常运营与成员邀请，不含转让老板",
  roaster: "可录入烘焙与库存，不可改成员",
  sales: "可称重、按绑定价格结算和核对订单，不可改生产和配方",
  viewer: "仅查看台账，不可改写",
};

export const ROLE_RECIPE_NOTE = "配方仅老板、管理、烘豆师可见；只读不可见。";

export const INVITEABLE_ROLES: StudioRole[] = ["manager", "roaster", "sales", "viewer"];

export function canManageMembers(role: StudioRole | null | undefined) {
  return role === "owner" || role === "manager";
}

export function canWriteBusiness(role: StudioRole | null | undefined) {
  return role === "owner" || role === "manager" || role === "roaster";
}

/**
 * 本地批次 API 不读取工作室角色。只读限制目前只在界面。
 * 云端 RLS 不在此常量范围内，也不能把界面禁用当成接口已拒绝。
 */
export const LOCAL_ROAST_API_ENFORCES_ROLE = false;

export function canEditRecipes(role: StudioRole | null | undefined) {
  return role === "owner" || role === "manager";
}

export function canReadRecipeDetails(role: StudioRole | null | undefined) {
  return role === "owner" || role === "manager" || role === "roaster";
}

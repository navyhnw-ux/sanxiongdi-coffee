export type StudioRole = "owner" | "manager" | "roaster" | "viewer";

export const ROLE_LABEL: Record<StudioRole, string> = {
  owner: "所有者",
  manager: "管理员",
  roaster: "烘豆师",
  viewer: "只读",
};

export const INVITEABLE_ROLES: StudioRole[] = ["manager", "roaster", "viewer"];

export function canManageMembers(role: StudioRole | null | undefined) {
  return role === "owner" || role === "manager";
}

export function canWriteBusiness(role: StudioRole | null | undefined) {
  return role === "owner" || role === "manager" || role === "roaster";
}

export function canEditRecipes(role: StudioRole | null | undefined) {
  return role === "owner" || role === "manager";
}

export function canReadRecipeDetails(role: StudioRole | null | undefined) {
  return role === "owner" || role === "manager" || role === "roaster";
}

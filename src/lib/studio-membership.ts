import type { SupabaseClient } from "@supabase/supabase-js";
import type { StudioRole } from "./studio-roles";

export type StudioPlan = "free" | "lite" | "professional" | "business";
export type StudioCapability = "coreWrite" | "counter" | "storefront" | "historyRead" | "basicExport";

export type StudioMembership = {
  studioId: string;
  studioName: string | null;
  role: StudioRole;
  plan: StudioPlan;
  status: "free" | "trial" | "active" | "internal" | "expired";
  endsAt: string | null;
  usage?: {
    monthlyRoasts: number; greenBeans: number; members: number; memberLimit: number | null;
    workspaces: { owned: number; limit: number };
  };
  trialAvailable: boolean;
  trialDays: number;
  capabilities: Record<StudioCapability, boolean>;
};

export type MembershipErrorCode = "ENTITLEMENT_REQUIRED" | "FORBIDDEN" | "MEMBERSHIP_UNAVAILABLE";

export class StudioMembershipError extends Error {
  constructor(public readonly code: MembershipErrorCode, message: string) {
    super(message);
    this.name = "StudioMembershipError";
  }
}

export async function assertStudioCapability(
  supabase: SupabaseClient,
  studioId: string,
  capability: StudioCapability,
) {
  const { data, error } = await supabase.rpc("studio_membership_v1", { p_studio_id: studioId });
  if (error?.code === "42501") {
    throw new StudioMembershipError("FORBIDDEN", "当前账号无权访问该工作室。");
  }
  const membership = data as StudioMembership | null;
  if (error || membership?.studioId !== studioId || typeof membership.capabilities?.[capability] !== "boolean") {
    throw new StudioMembershipError("MEMBERSHIP_UNAVAILABLE", "暂时无法确认工作室套餐权限，请重试。");
  }
  if (!membership.capabilities[capability]) {
    throw new StudioMembershipError("ENTITLEMENT_REQUIRED", "当前工作室套餐未开放此操作，请查看会员与套餐。");
  }
}

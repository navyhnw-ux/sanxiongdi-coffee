import { resolveActiveMembership } from "@/lib/active-studio-context";
import {
  ForbiddenError,
  UnauthorizedError,
  isForbidden,
  isUnauthorized,
} from "@/db/runtime";
import { jsonError } from "@/lib/api";
import { canWriteBusiness, type StudioRole } from "@/lib/studio-roles";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  createServerSupabaseClient,
  getAuthUser,
} from "@/lib/supabase/server";

export type MerchantWriteDecision =
  | { ok: true }
  | {
      ok: false;
      httpStatus: 401 | 403;
      code: "UNAUTHENTICATED" | "FORBIDDEN";
      message: string;
    };

/**
 * 预烘焙写入是否放行。
 * 未配置云端时与其他本地预览一样放行。
 * 已配置时要求登录、当前工作室，以及可写角色。只读角色拒绝。
 */
export function decideMerchantPreorderWrite(input: {
  configured: boolean;
  signedIn: boolean;
  membershipOk: boolean;
  membershipMessage?: string;
  role?: StudioRole | null;
}): MerchantWriteDecision {
  if (!input.configured) return { ok: true };
  if (!input.signedIn) {
    return {
      ok: false,
      httpStatus: 401,
      code: "UNAUTHENTICATED",
      message: "请先登录后再访问业务数据",
    };
  }
  if (!input.membershipOk) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      message: input.membershipMessage?.trim() || "请先选择当前工作室",
    };
  }
  if (!canWriteBusiness(input.role)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      message: "当前角色为只读，无法改写业务数据",
    };
  }
  return { ok: true };
}

/**
 * 核对商家身份。不打开工作室数据库，也不把快照写回云端。
 * 预烘焙订单仍只落在本地预览文件。
 */
export async function assertMerchantPreorderWrite(): Promise<void> {
  if (!isSupabaseConfigured()) return;

  const user = await getAuthUser();
  if (!user) {
    const denied = decideMerchantPreorderWrite({
      configured: true,
      signedIn: false,
      membershipOk: false,
    });
    if (!denied.ok) throw new UnauthorizedError(denied.message);
    return;
  }

  const supabase = await createServerSupabaseClient();
  const active = await resolveActiveMembership(supabase, user.id);
  if (!active.ok) {
    if (active.code === "QUERY_FAILED") {
      throw new Error(`读取工作室成员失败: ${active.message}`);
    }
    throw new ForbiddenError(active.message);
  }

  const decision = decideMerchantPreorderWrite({
    configured: true,
    signedIn: true,
    membershipOk: true,
    role: active.role,
  });
  if (!decision.ok) throw new ForbiddenError(decision.message);
}

export function merchantWriteErrorResponse(error: unknown) {
  if (isUnauthorized(error)) {
    return jsonError("UNAUTHENTICATED", error.message, 401);
  }
  if (isForbidden(error)) {
    return jsonError("FORBIDDEN", error.message, 403);
  }
  return null;
}

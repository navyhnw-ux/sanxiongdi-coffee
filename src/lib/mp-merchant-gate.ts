import { forwardConsumerRequest, cloudMerchantGatewayUnavailableResponse } from "@/services/mp/consumer-backend";
import { resolveActiveMembership } from "@/lib/active-studio-context";
import {
  ForbiddenError,
  UnauthorizedError,
  isForbidden,
  isUnauthorized,
} from "@/db/runtime";
import { jsonError } from "@/lib/api";
import { canWriteBusiness, type StudioRole } from "@/lib/studio-roles";
import { assertStudioCapability, StudioMembershipError } from "@/lib/studio-membership";
import { EXPECTED_STUDIO_HEADER } from "@/lib/tablet-counter";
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

/** The cookie selects a Workspace. The gateway verifies the user and that Workspace on every call. */
export async function relayMerchantOrder(
  baseUrl: string,
  path: string,
  request: Request,
): Promise<Response> {
  if (!isSupabaseConfigured()) return cloudMerchantGatewayUnavailableResponse();

  const supabase = await createServerSupabaseClient();
  const user = await getAuthUser();
  if (!user) return jsonError("UNAUTHENTICATED", "请先登录后再访问订单", 401);
  const active = await resolveActiveMembership(supabase, user.id);
  if (!active.ok) return jsonError("FORBIDDEN", "请先选择当前工作室", 403);
  const expected = request.headers.get(EXPECTED_STUDIO_HEADER);
  if (expected !== null && expected !== active.studioId) {
    return jsonError("FORBIDDEN", "工作室已切换，请回到原工作室后重试。", 403);
  }
  if (request.method !== "GET") {
    if (!canWriteBusiness(active.role)) return jsonError("FORBIDDEN", "当前工作室角色不可修改店铺数据。", 403);
    try {
      await assertStudioCapability(supabase, active.studioId, "storefront");
    } catch (error) {
      if (!(error instanceof StudioMembershipError)) throw error;
      return jsonError(error.code, error.message, error.code === "MEMBERSHIP_UNAVAILABLE" ? 503 : 403);
    }
  }

  // The token is transported to a second independent identity check at the gateway.
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return jsonError("UNAUTHENTICATED", "请先登录后再访问订单", 401);

  const url = new URL(request.url);
  url.search = new URLSearchParams({ workspace: active.studioId }).toString();
  const headers = new Headers({ authorization: `Bearer ${token}` });
  const key = request.headers.get("idempotency-key");
  if (key) headers.set("idempotency-key", key);
  const body = request.method === "GET" ? undefined : await request.text();
  return forwardConsumerRequest(baseUrl, path, new Request(url, { method: request.method, headers, body }));
}

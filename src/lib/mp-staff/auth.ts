import { createClient, type SupabaseClient, type User, type Session } from "@supabase/supabase-js";
import { parseActiveStudioId } from "@/lib/active-studio";
import { readStudioMembership } from "@/lib/active-studio-context";
import { isStudioRole, pickDataOwnerId, type StudioMemberRow } from "@/lib/studio-access";
import { assertNoServiceRoleInEnv, getSupabasePublishableKey, getSupabaseUrl, isSupabaseConfigured } from "@/lib/supabase/env";
import { StudioMembershipError, type StudioMembership } from "@/lib/studio-membership";
import { canReadRecipeDetails, canWriteBusiness } from "@/lib/studio-roles";

export class StaffError extends Error {
  constructor(public readonly code: string, message: string, public readonly status: number) {
    super(message);
  }
}

export function staffOk(value: unknown) {
  return Response.json({ ok: true, value }, { headers: { "Cache-Control": "private, no-store" } });
}

export function staffFailure(error: unknown) {
  const failure = error instanceof StaffError ? error : error instanceof StudioMembershipError
    ? new StaffError(error.code, error.message, error.code === "MEMBERSHIP_UNAVAILABLE" ? 503 : 403)
    : new StaffError("SERVICE_UNAVAILABLE", "服务暂不可用，请稍后重试。", 503);
  return Response.json({ ok: false, error: { code: failure.code, message: failure.message } }, {
    status: failure.status, headers: { "Cache-Control": "private, no-store" },
  });
}

// No cookies, service role, or consumer session. The user JWT is also the RLS identity.
export function staffClient(jwt?: string): SupabaseClient {
  if (!isSupabaseConfigured()) throw new StaffError("AUTH_UNAVAILABLE", "员工认证服务尚未配置。", 503);
  assertNoServiceRoleInEnv();
  return createClient(getSupabaseUrl()!, getSupabasePublishableKey()!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(jwt ? { global: { headers: { Authorization: `Bearer ${jwt}` } } } : {}),
  });
}

export function bearer(request: Request): string {
  // JWT shape excludes both customer access/refresh tokens and API keys.
  const token = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(
    request.headers.get("authorization") ?? "",
  )?.[1];
  if (!token || token.length > 8192) throw new StaffError("UNAUTHENTICATED", "请使用 OS 员工账号登录。", 401);
  return token;
}

export function verifyStaffUser(user: User | null | undefined): User {
  if (!user) throw new StaffError("UNAUTHENTICATED", "员工会话已失效，请重新登录。", 401);
  if (user.banned_until && Date.parse(user.banned_until) > Date.now()) {
    throw new StaffError("FORBIDDEN", "账号已停用。", 403);
  }
  if (!user.email_confirmed_at) throw new StaffError("EMAIL_UNVERIFIED", "请先完成邮箱验证。", 403);
  return user;
}

export async function authenticateStaff(request: Request) {
  const token = bearer(request);
  const client = staffClient(token);
  const { data, error } = await client.auth.getUser(token);
  if (error?.code === "user_banned") throw new StaffError("FORBIDDEN", "账号已停用。", 403);
  if (error && (!error.status || error.status >= 500)) {
    throw new StaffError("AUTH_UNAVAILABLE", "暂时无法确认登录身份。", 503);
  }
  return { client, user: verifyStaffUser(error ? null : data.user), token };
}

export function staffSession(session: Session | null) {
  if (!session) throw new StaffError("UNAUTHENTICATED", "登录未完成，请重新登录。", 401);
  const user = verifyStaffUser(session.user);
  return { accessToken: session.access_token, refreshToken: session.refresh_token,
    expiresAt: session.expires_at ?? Math.floor(Date.now() / 1000) + session.expires_in,
    email: user.email ?? "" };
}

export function authFailure(error: { code?: string; status?: number } | null) {
  if (error?.code === "email_not_confirmed") return new StaffError("EMAIL_UNVERIFIED", "请先输入邮件中的验证码，或在 Web OS 完成邮箱验证。", 403);
  if (error?.code === "user_banned") return new StaffError("FORBIDDEN", "账号已停用。", 403);
  if (error?.status === 429) return new StaffError("RATE_LIMITED", "操作过于频繁，请稍后重试。", 429);
  if (!error?.status || error.status >= 500) return new StaffError("AUTH_UNAVAILABLE", "认证服务暂不可用，请稍后重试。", 503);
  return new StaffError("UNAUTHENTICATED", "邮箱、密码或会话无效，请重新登录。", 401);
}

export async function staffWorkspaces(client: SupabaseClient, userId: string) {
  const { data, error } = await client.from("studio_members")
    .select("studio_id,role,studios(name,archived_at,suspended_at)")
    .eq("user_id", userId).eq("status", "active").order("studio_id").limit(500);
  if (error || !data || data.length === 500) throw new StaffError("QUERY_FAILED", "无法完整读取工作室列表。", 503);
  return data.flatMap(row => {
    const studio = Array.isArray(row.studios) ? row.studios[0] : row.studios;
    const id = parseActiveStudioId(row.studio_id);
    if (!id || !studio || studio.archived_at || studio.suspended_at || !isStudioRole(row.role)) return [];
    return [{ id, name: studio.name ?? "工作室", role: row.role }];
  });
}

// Both the membership and the entitlement RPC check live tenant identity/lifecycle.
// No implicit default or first membership, and no platform bypass.
export async function staffStudio(client: SupabaseClient, userId: string, rawId: string | null) {
  const id = parseActiveStudioId(rawId);
  if (!id) throw new StaffError("STUDIO_REQUIRED", "请明确选择工作室。", 400);
  const member = await readStudioMembership(client, userId, id);
  if (!member.ok) throw member.code === "QUERY_FAILED"
    ? new StaffError("QUERY_FAILED", "暂时无法确认工作室成员身份。", 503)
    : new StaffError("FORBIDDEN", "你不是该工作室的有效成员。", 403);
  const { data, error } = await client.rpc("studio_membership_v1", { p_studio_id: id });
  if (error?.code === "42501") throw new StaffError("FORBIDDEN", "工作室不可用或成员权限已失效。", 403);
  const entitlement = data as StudioMembership | null;
  if (error || !entitlement || entitlement.studioId !== id || entitlement.role !== member.role ||
      typeof entitlement.capabilities?.coreWrite !== "boolean") {
    throw new StaffError("QUERY_FAILED", "暂时无法确认工作室权限。", 503);
  }
  return {
    id, role: member.role, name: member.studioName ?? "工作室",
    canReadRecipes: canReadRecipeDetails(member.role),
    canWrite: canWriteBusiness(member.role) && entitlement.capabilities.coreWrite,
    member,
  };
}

export async function staffDataOwner(client: SupabaseClient, studio: Awaited<ReturnType<typeof staffStudio>>) {
  if (studio.member.dataOwnerId) return studio.member.dataOwnerId;
  const { data, error } = await client.from("studio_members").select("user_id,role,status").eq("studio_id", studio.id);
  if (error) throw new StaffError("QUERY_FAILED", "无法确认经营数据归属。", 503);
  return pickDataOwnerId((data ?? []) as StudioMemberRow[], studio.member.createdBy);
}

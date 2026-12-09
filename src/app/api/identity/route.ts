import { isSameOriginMutation } from "@/lib/same-origin";
import { workspaceState } from "@/lib/workspace-state";
import { NextResponse } from "next/server";
import { parseActiveStudioId } from "@/lib/active-studio";
import { clearActiveStudioCookie, readActiveStudioCookie, resolveActiveMembership, writeActiveStudioCookie } from "@/lib/active-studio-context";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const failure = (code: string, message: string, status: number) =>
  NextResponse.json({ ok: false, error: { code, message } }, { status });
const success = (value: unknown) => NextResponse.json({ ok: true, value });

async function identity() {
  if (!isSupabaseConfigured()) return { failure: failure("UNAVAILABLE", "当前未连接认证服务。", 503) };
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.getUser();
  if (error?.code === "user_banned") return { failure: failure("account_disabled", "账号已停用。", 403) };
  if (!data.user) return { failure: failure(
    error?.code === "session_not_found" || error?.code === "refresh_token_not_found" ? "session_expired" : "unauthenticated",
    "请重新登录。", 401,
  ) };
  if (!data.user.email_confirmed_at) return { failure: failure("email_unverified", "请先验证邮箱。", 403) };
  return { supabase, user: data.user };
}

export async function GET() {
  const context = await identity();
  if (context.failure) return context.failure;
  const { supabase, user } = context;
  const [profile, archived, admin, active, memberships, previous] = await Promise.all([
    supabase.from("profiles").select("default_studio_id").eq("id", user.id).maybeSingle(),
    supabase.rpc("list_archived_studios_v2"),
    supabase.rpc("platform_access_v2"),
    resolveActiveMembership(supabase, user.id),
    supabase.from("studio_members").select("id", { count: "exact", head: true })
      .eq("user_id", user.id).eq("status", "active"),
    readActiveStudioCookie(),
  ]);
  if (profile.error || archived.error || admin.error || memberships.error || (!active.ok && active.code === "QUERY_FAILED")) {
    return failure("query_failed", "暂时无法读取账号和工作室信息，请重试。", 503);
  }
  if (!active.ok && previous) await clearActiveStudioCookie();
  const studioState = workspaceState({ active: active.ok, previous: Boolean(previous), count: memberships.count });
  return success({
    studioState, membershipCount: memberships.count,
    authState: "authenticated", email: user.email,
    defaultStudioId: profile.data?.default_studio_id ?? null,
    activeStudioId: active.ok ? active.studioId : null,
    archivedStudios: archived.data, platformAdmin: admin.data === true,
  });
}

const PLATFORM_READS = ["overview", "users", "studios", "members", "invites", "audit"];
const PLATFORM_WRITES = ["disable", "enable", "revoke_sessions", "studio_archive", "studio_restore", "member_remove", "invite_revoke"];

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) {
    return failure("FORBIDDEN", "请求来源无效。", 403);
  }
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") return failure("INVALID_INPUT", "操作无效。", 400);
  const context = await identity();
  if (context.failure) return context.failure;
  const { supabase } = context;
  const { action } = body;
  const id = typeof body.id === "string" ? parseActiveStudioId(body.id) : null;
  if (body.id != null && !id) return failure("INVALID_INPUT", "标识无效。", 400);

  let result;
  if (action === "create") {
    if (!id || typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 80) {
      return failure("INVALID_INPUT", "工作室名称须为 1 至 80 个字符。", 400);
    }
    result = await supabase.rpc("create_studio_v2", { p_name: body.name.trim(), p_request_id: id });
    if (!result.error) await writeActiveStudioCookie(id);
  } else if (["archive", "restore", "transfer"].includes(action) && id) {
    const target = typeof body.target === "string" ? parseActiveStudioId(body.target) : null;
    result = await supabase.rpc("manage_studio_v2", { p_studio_id: id, p_action: action, p_target: target });
    if (!result.error && action === "archive" && await readActiveStudioCookie() === id) {
      await clearActiveStudioCookie();
    }
  } else if (action === "default") {
    result = await supabase.rpc("set_default_studio_v2", { p_studio_id: id });
  } else if (action === "sessions") {
    result = await supabase.rpc("account_sessions_v2", { p_revoke: id });
  } else if (action.startsWith("platform.")) {
    const operation = action.slice("platform.".length);
    if (!PLATFORM_READS.includes(operation) && !PLATFORM_WRITES.includes(operation)) {
      return failure("INVALID_INPUT", "操作无效。", 400);
    }
    result = await supabase.rpc("platform_manage_v2", {
      p_action: operation, p_target: id, p_offset: Number.isInteger(body.offset) ? body.offset : 0,
    });
  } else {
    return failure("INVALID_INPUT", "操作无效。", 400);
  }
  if (result.error) {
    if (result.error.code === "42501") return failure("FORBIDDEN", "当前账号无权执行此操作。", 403);
    if (result.error.code === "22023") return failure("INVALID_INPUT", "操作参数无效。", 400);
    if (result.error.code === "P0002") return failure("NOT_FOUND", "目标不存在或不可用。", 404);
    if (result.error.message === "LAST_OWNER") return failure("LAST_OWNER", "请先为相关工作室指定另一位有效 Owner。", 409);
    if (result.error.code === "23505") return failure("CONFLICT", "请求与已有记录冲突。", 409);
    return failure("query_failed", "暂时无法完成操作，请重试。", 503);
  }
  return success(result.data);
}

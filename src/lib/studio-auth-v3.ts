import { resolveActiveMembership } from "@/lib/active-studio-context";
import { jsonError } from "@/lib/api";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function verifiedStudioUser() {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, response: jsonError("AUTH_UNAVAILABLE", "认证服务暂不可用。", 503) };
  }
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.getUser().catch(() => ({
    data: { user: null }, error: { status: 503, code: "AUTH_UNAVAILABLE" },
  }));
  if (error?.code === "user_banned") {
    return { ok: false as const, response: jsonError("FORBIDDEN", "账号已停用。", 403) };
  }
  if (error && (!error.status || error.status >= 500)) {
    return { ok: false as const, response: jsonError("AUTH_UNAVAILABLE", "认证服务暂不可用。", 503) };
  }
  const user = data.user;
  if (error || !user) return { ok: false as const, response: jsonError("UNAUTHENTICATED", "请先登录。", 401) };
  if (!user.email_confirmed_at) {
    return { ok: false as const, response: jsonError("EMAIL_UNVERIFIED", "请先验证邮箱。", 403) };
  }
  return { ok: true as const, supabase, user };
}

export async function verifiedActiveStudio() {
  const context = await verifiedStudioUser();
  if (!context.ok) return context;
  const active = await resolveActiveMembership(context.supabase, context.user.id);
  if (!active.ok) {
    return { ok: false as const, response: active.code === "QUERY_FAILED"
      ? jsonError(active.code, "暂时无法读取工作室，请重试。", 503)
      : jsonError(active.code, active.message, active.httpStatus) };
  }
  return { ...context, active };
}

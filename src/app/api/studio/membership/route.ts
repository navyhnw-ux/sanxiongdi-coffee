import { resolveActiveMembership } from "@/lib/active-studio-context";
import { parseActiveStudioId } from "@/lib/active-studio";
import { jsonError, jsonOk } from "@/lib/api";
import { isSameOriginMutation } from "@/lib/same-origin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

async function handleMembership(expectedStudio?: string) {
  if (!isSupabaseConfigured()) {
    return jsonError("MEMBERSHIP_UNAVAILABLE", "当前预览未连接工作室认证服务。", 503);
  }
  const supabase = await createServerSupabaseClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError?.code === "user_banned" || (user && !user.email_confirmed_at)) {
    return jsonError("FORBIDDEN", "当前账号无法访问工作室会员服务。", 403);
  }
  if (!user) return jsonError("UNAUTHENTICATED", "请先登录。", 401);
  const active = await resolveActiveMembership(supabase, user.id);
  if (!active.ok) {
    return active.code === "QUERY_FAILED"
      ? jsonError("MEMBERSHIP_UNAVAILABLE", "暂时无法读取工作室，请重试。", 503)
      : jsonError(active.code, active.message, active.httpStatus);
  }
  if (expectedStudio && expectedStudio !== active.studioId) {
    return jsonError("STUDIO_CHANGED", "当前工作室已切换，请刷新后重试。", 409);
  }
  const { data, error } = await supabase.rpc(
    expectedStudio ? "studio_trial_start_v1" : "studio_membership_v1",
    { p_studio_id: active.studioId },
  );
  if (error?.code === "42501") return jsonError("FORBIDDEN", "当前账号没有此工作室的操作权限。", 403);
  if (error?.code === "23514") return jsonError("TRIAL_UNAVAILABLE", "该工作室当前无法开启试用。", 409);
  if (error || !data) return jsonError("MEMBERSHIP_UNAVAILABLE", "暂时无法读取会员信息，请重试。", 503);
  const response = jsonOk(data);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function GET() {
  return handleMembership();
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("FORBIDDEN", "请求来源无效。", 403);
  const body: unknown = await request.json().catch(() => null);
  const studioId = parseActiveStudioId(body && typeof body === "object" && "studioId" in body &&
    typeof body.studioId === "string" ? body.studioId : undefined);
  if (!studioId) return jsonError("INVALID_INPUT", "请选择工作室。", 400);
  return handleMembership(studioId);
}

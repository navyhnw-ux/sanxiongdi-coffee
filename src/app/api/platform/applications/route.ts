import { parseActiveStudioId } from "@/lib/active-studio";
import { jsonError, jsonOk } from "@/lib/api";
import { isSameOriginMutation } from "@/lib/same-origin";
import { APPLICATION_STATUSES, type ApplicationStatus } from "@/lib/studio-application";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

type Operation =
  | { rpc: "platform_studio_applications_v3"; params: { p_status: ApplicationStatus | null; p_offset: number } }
  | { rpc: "platform_review_studio_v3"; params: { p_application_id: string; p_decision: "approve" | "reject"; p_reason: string | null } }
  | { rpc: "platform_studio_state_v3"; params: { p_studio_id: string; p_action: "suspend" | "resume" } };

async function run({ rpc, params }: Operation) {
  if (!isSupabaseConfigured()) return jsonError("AUTH_UNAVAILABLE", "当前环境未连接认证服务。", 503);
  const supabase = await createServerSupabaseClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError?.code === "user_banned" || (user && !user.email_confirmed_at)) {
    return jsonError("FORBIDDEN", "当前账号无法访问入驻审核。", 403);
  }
  if (!user) return jsonError("UNAUTHENTICATED", "请先登录。", 401);

  const { data, error } = await supabase.rpc(rpc, params);
  if (error?.code === "42501") return jsonError("FORBIDDEN", "当前账号没有平台管理权限。", 403);
  if (error?.code === "P0002") return jsonError("NOT_FOUND", "找不到该申请或工作室。", 404);
  if (error?.code === "23514" || error?.code === "40001") {
    return jsonError("APPLICATION_CONFLICT", "申请或工作室状态已变更，请刷新后重试。", 409);
  }
  if (error?.code === "22023") return jsonError("INVALID_INPUT", "请检查审核信息。", 400);
  if (error) return jsonError("APPLICATIONS_UNAVAILABLE", "暂时无法处理工作室申请。", 503);

  const value = rpc === "platform_studio_applications_v3" ? { applications: data }
    : rpc === "platform_review_studio_v3" ? { application: data } : null;
  const response = jsonOk(value);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const status = query.get("status") ?? "pending";
  const offset = query.get("offset") ?? "0";
  if ((status !== "all" && !APPLICATION_STATUSES.includes(status as ApplicationStatus)) ||
      !/^\d{1,6}$/.test(offset) || Number(offset) > 100000) {
    return jsonError("INVALID_INPUT", "筛选条件无效。", 400);
  }
  return run({
    rpc: "platform_studio_applications_v3",
    params: { p_status: status === "all" ? null : status as ApplicationStatus, p_offset: Number(offset) },
  });
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("FORBIDDEN", "请求来源无效。", 403);
  const body: unknown = await request.json().catch(() => null);
  const input = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const id = parseActiveStudioId(typeof input.id === "string" ? input.id : undefined);
  if (!id) return jsonError("INVALID_INPUT", "标识无效。", 400);

  if (input.action === "suspend" || input.action === "resume") {
    return run({ rpc: "platform_studio_state_v3", params: { p_studio_id: id, p_action: input.action } });
  }
  if (input.action !== "approve" && input.action !== "reject") {
    return jsonError("INVALID_INPUT", "审核操作无效。", 400);
  }
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (reason.length > 1000 || (input.action === "reject" && !reason)) {
    return jsonError("INVALID_INPUT", "拒绝申请时请填写原因，最多 1000 字。", 400);
  }
  return run({
    rpc: "platform_review_studio_v3",
    params: { p_application_id: id, p_decision: input.action, p_reason: reason || null },
  });
}

import { jsonError, jsonOk } from "@/lib/api";
import { parseActiveStudioId } from "@/lib/active-studio";
import { isSameOriginMutation } from "@/lib/same-origin";
import { verifiedStudioUser } from "@/lib/studio-auth-v3";

export async function GET() {
  const context = await verifiedStudioUser();
  if (!context.ok) return context.response;
  const { data, error } = await context.supabase.rpc("studio_applications_v3");
  if (error || !Array.isArray(data)) {
    return jsonError("APPLICATION_UNAVAILABLE", "暂时无法读取工作室申请，请重试。", 503);
  }
  const response = jsonOk({ applications: data });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("FORBIDDEN", "请求来源无效。", 403);
  const body = await request.json().catch(() => null);
  const id = typeof body?.id === "string" ? parseActiveStudioId(body.id) : null;
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const details = typeof body?.details === "string" ? body.details.trim() : "";
  if (!id || !name || name.length > 80 || details.length > 2000) {
    return jsonError("INVALID_INPUT", "工作室名称须为 1 至 80 个字符，申请说明最多 2000 个字符。");
  }
  const context = await verifiedStudioUser();
  if (!context.ok) return context.response;
  const { data, error } = await context.supabase.rpc("studio_application_submit_v3", {
    p_request_id: id, p_name: name, p_details: details,
  });
  return applicationResponse(data, error);
}

export async function PATCH(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("FORBIDDEN", "请求来源无效。", 403);
  const body = await request.json().catch(() => null);
  const id = typeof body?.id === "string" ? parseActiveStudioId(body.id) : null;
  const details = typeof body?.details === "string" ? body.details.trim() : "";
  if (!id || !details || details.length > 2000) {
    return jsonError("INVALID_INPUT", "补充说明须为 1 至 2000 个字符。");
  }
  const context = await verifiedStudioUser();
  if (!context.ok) return context.response;
  const { data, error } = await context.supabase.rpc("studio_application_supplement_v3", {
    p_application_id: id, p_details: details,
  });
  return applicationResponse(data, error);
}

function applicationResponse(data: unknown, error: { code: string; message?: string } | null) {
  if (error?.code === "22023") return jsonError("INVALID_INPUT", "工作室申请内容无效。");
  if (error?.code === "42501") return jsonError("FORBIDDEN", "当前账号无权提交工作室申请。", 403);
  if (error?.code === "P0002") return jsonError("NOT_FOUND", "申请不存在或不可用。", 404);
  if (error?.message === "WORKSPACE_LIMIT") return jsonError("WORKSPACE_LIMIT", "工作室所有者的额度已满，Business 可拥有 3 个工作室。", 409);
  if (error?.code === "23505" || error?.code === "23514") {
    return jsonError("APPLICATION_CONFLICT", "当前申请状态不允许此操作，请刷新申请进度。", 409);
  }
  if (error || !data) return jsonError("APPLICATION_UNAVAILABLE", "暂时无法提交申请，请重试。", 503);
  const response = jsonOk({ application: data });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

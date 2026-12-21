import { parseActiveStudioId } from "@/lib/active-studio";
import { jsonError, jsonOk } from "@/lib/api";
import { isSameOriginMutation } from "@/lib/same-origin";
import { verifiedActiveStudio, verifiedStudioUser } from "@/lib/studio-auth-v3";

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("FORBIDDEN", "请求来源无效。", 403);
  const body = await request.json().catch(() => null);
  const action = body?.action;
  const workspace = action === "workspace" || action === "feedback";
  if (!workspace && !["overview","resolve","open_feedback","close_feedback"].includes(action)) {
    return jsonError("INVALID_INPUT", "不支持此操作。", 400);
  }
  const id = typeof body.id === "string" ? parseActiveStudioId(body.id) : null;
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if ((["resolve","feedback"].includes(action) && !id) || (action === "feedback" && (!message || message.length > 1000))) {
    return jsonError("INVALID_INPUT", "请检查反馈编号和内容。", 400);
  }
  const activeContext = workspace ? await verifiedActiveStudio() : null;
  const context = activeContext ?? await verifiedStudioUser();
  if (!context.ok) return context.response;
  let studio: string | null = null;
  if (workspace) {
    if (!activeContext?.ok || activeContext.active.studioId !== body.studio) {
      return jsonError("STUDIO_CHANGED", "当前工作室已变更，请刷新。", 409);
    }
    studio = activeContext.active.studioId;
  } else {
    const { data, error } = await context.supabase.rpc("platform_access_v2");
    if (error || data !== true) return jsonError("FORBIDDEN", "需要平台管理权限。", 403);
  }
  const { data, error } = await context.supabase.rpc("commercial_operations_v12", {
    p_action: action, p_studio: studio, p_id: ["resolve","feedback"].includes(action) ? id : null,
    p_message: action === "feedback" ? message : null,
  });
  if (error?.code === "42501") return jsonError("FORBIDDEN", "没有此操作的权限。", 403);
  if (error?.message === "RATE_LIMIT") return jsonError("RATE_LIMIT", "每小时最多提交 5 次反馈。", 429);
  if (error) return jsonError("UNAVAILABLE", "暂时无法处理，请刷新后重试。", 503);
  const response = jsonOk(data);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

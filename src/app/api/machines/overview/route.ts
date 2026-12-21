import { jsonError, jsonOk } from "@/lib/api";
import { verifiedActiveStudio } from "@/lib/studio-auth-v3";

export async function GET(request: Request) {
  const context = await verifiedActiveStudio();
  if (!context.ok) return context.response;
  const studio = context.active.studioId;
  if (request.headers.get("x-expected-studio-id") !== studio || context.active.role === "sales") {
    return jsonError("FORBIDDEN", "工作室或岗位已变更，请刷新设备列表。", 403);
  }
  const { data, error } = await context.supabase.rpc("machine_comparison_v12", { p_studio_id: studio });
  if (error || !Array.isArray(data)) return jsonError("QUERY_FAILED", "暂时无法读取设备状态。", 503);
  const response = jsonOk(data);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

import { jsonError, jsonOk } from "@/lib/api";
import { parseActiveStudioId } from "@/lib/active-studio";
import { verifiedActiveStudio } from "@/lib/studio-auth-v3";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const device = parseActiveStudioId(searchParams.get("device"));
  const batch = searchParams.get("batch");
  if (!device || !batch || batch.length > 128) return jsonError("INVALID_INPUT", "设备或批次无效。", 400);
  const context = await verifiedActiveStudio();
  if (!context.ok) return context.response;
  const expected = request.headers.get("x-expected-studio-id");
  if (expected !== null && expected !== context.active.studioId) {
    return jsonError("FORBIDDEN", "工作室已切换，请刷新设备列表。", 403);
  }
  const { data, error } = await context.supabase.rpc("machine_bridge_curve", {
    p_studio_id: context.active.studioId,
    p_device_id: device,
    p_batch_id: batch,
  });
  if (error) return jsonError("QUERY_FAILED", "暂时无法读取采样。", 503);
  const response = jsonOk(data ?? []);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

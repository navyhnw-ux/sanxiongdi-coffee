import { getMachineById } from "@/domain/machine-registry";
import { parseActiveStudioId } from "@/lib/active-studio";
import { jsonError, jsonOk } from "@/lib/api";
import { isSameOriginMutation } from "@/lib/same-origin";
import { verifiedActiveStudio } from "@/lib/studio-auth-v3";

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("FORBIDDEN", "请求来源无效。", 403);
  const context = await verifiedActiveStudio();
  if (!context.ok) return context.response;
  if (context.active.role !== "owner" || request.headers.get("x-expected-studio-id") !== context.active.studioId) {
    return jsonError("FORBIDDEN", "只有当前工作室所有者可以登记设备。", 403);
  }
  const body = await request.json().catch(() => null);
  const deviceUser = typeof body?.deviceUser === "string" ? parseActiveStudioId(body.deviceUser) : null;
  const brand = typeof body?.brand === "string" ? getMachineById(body.brand) : null;
  if (!deviceUser || !brand || brand.id === "generic-file" ||
    typeof body?.machineId !== "string" || body.machineId.length < 1 || body.machineId.length > 128) {
    return jsonError("INVALID_INPUT", "请选择有效品牌和烘豆机，填写设备账号 UUID。", 400);
  }

  const { data, error } = await context.supabase.rpc("machine_bridge_register", {
    p_studio_id: context.active.studioId,
    p_machine_id: body.machineId,
    p_device_user: deviceUser,
    p_brand: brand.brand,
  });
  if (error?.code === "42501") return jsonError("FORBIDDEN", "设备账号或烘豆机未获当前工作室授权。", 403);
  if (error?.code === "23505") return jsonError("CONFLICT", "该设备账号已登记。", 409);
  if (error || typeof data !== "string") return jsonError("QUERY_FAILED", "暂时无法登记设备。", 503);
  return jsonOk({ deviceId: data }, 201);
}

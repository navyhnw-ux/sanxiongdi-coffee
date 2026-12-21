import { resolveActiveMembership } from "@/lib/active-studio-context";
import { parseActiveStudioId } from "@/lib/active-studio";
import { jsonError, jsonOk } from "@/lib/api";
import { isSameOriginMutation } from "@/lib/same-origin";
import { verifiedStudioUser } from "@/lib/studio-auth-v3";

async function handleMembership(expectedStudio?: string) {
  const auth = await verifiedStudioUser();
  if (!auth.ok) return auth.response;
  const { supabase, user } = auth;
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
  if (error || data?.studioId !== active.studioId) return jsonError("MEMBERSHIP_UNAVAILABLE", "暂时无法读取会员信息，请重试。", 503);
  // The original trial RPC returns the legacy snapshot without current usage.
  // Re-read with the same verified principal and tenant after the grant commits.
  if (expectedStudio && !data.usage) {
    const refreshed = await supabase.rpc("studio_membership_v1", { p_studio_id: active.studioId });
    if (refreshed.error?.code === "42501") return jsonError("FORBIDDEN", "当前账号没有此工作室的操作权限。", 403);
    if (refreshed.error || refreshed.data?.studioId !== active.studioId || !refreshed.data?.usage) {
      return jsonError("MEMBERSHIP_UNAVAILABLE", "请刷新权限以确认试用状态。", 503);
    }
    return membershipResponse(refreshed.data);
  }
  return membershipResponse(data);
}

function membershipResponse(data: unknown) {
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

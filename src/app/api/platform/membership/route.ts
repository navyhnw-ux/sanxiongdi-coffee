import { parseActiveStudioId } from "@/lib/active-studio";
import { jsonError, jsonOk } from "@/lib/api";
import { isSameOriginMutation } from "@/lib/same-origin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

async function platformMembership(action: string, payload: Record<string, unknown>) {
  if (!isSupabaseConfigured()) return jsonError("MEMBERSHIP_UNAVAILABLE", "当前预览未连接认证服务。", 503);
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return jsonError("UNAUTHENTICATED", "请先登录。", 401);
  const { data, error } = await supabase.rpc("platform_membership_v1", {
    p_action: action,
    p_payload: payload,
  });
  if (error?.code === "42501") return jsonError("FORBIDDEN", "当前账号没有平台管理权限。", 403);
  if (error?.code === "P0002") return jsonError("NOT_FOUND", "授权记录不存在。", 404);
  if (error && /^(22|23)/.test(error.code)) return jsonError("INVALID_INPUT", "请检查套餐、工作室和到期时间。", 400);
  if (error || !data) return jsonError("MEMBERSHIP_UNAVAILABLE", "暂时无法处理会员配置，请重试。", 503);
  const response = jsonOk(data);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function GET(request: Request) {
  const target = new URL(request.url).searchParams.get("studioId");
  if (target === null) return platformMembership("config", {});
  const studioId = parseActiveStudioId(target);
  if (!studioId) return jsonError("INVALID_INPUT", "工作室标识无效。", 400);
  return platformMembership("studio", { studioId });
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("FORBIDDEN", "请求来源无效。", 403);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string" || !["setTrialDays", "setInviteHours", "setPlan", "grant", "revoke"].includes(body.action)) {
    return jsonError("INVALID_INPUT", "操作无效。", 400);
  }
  if (body.action === "setTrialDays" && (typeof body.trialDays !== "number" ||
      !Number.isInteger(body.trialDays) || body.trialDays < 0 || body.trialDays > 90)) {
    return jsonError("INVALID_INPUT", "试用须为 0 至 90 天。", 400);
  }
  if (body.action === "setInviteHours" && (typeof body.inviteHours !== "number" ||
      !Number.isInteger(body.inviteHours) || body.inviteHours < 1 || body.inviteHours > 168)) {
    return jsonError("INVALID_INPUT", "邀请有效期须为 1 至 168 小时。", 400);
  }
  if (body.action === "setPlan" && (typeof body.plan !== "string" ||
      !["free", "professional", "business"].includes(body.plan) ||
      [body.coreWrite, body.counter, body.storefront].some((value) => typeof value !== "boolean"))) {
    return jsonError("INVALID_INPUT", "套餐配置无效。", 400);
  }
  if (body.action === "setPlan" && (
      (body.memberLimit !== undefined && (typeof body.memberLimit !== "number" ||
        !Number.isInteger(body.memberLimit) || body.memberLimit < 1 || body.memberLimit > 10000)) ||
      (body.priceMinor != null && (typeof body.priceMinor !== "number" ||
        !Number.isInteger(body.priceMinor) || body.priceMinor < 0 || body.priceMinor > 100000000)))) {
    return jsonError("INVALID_INPUT", "套餐成员额度或人民币参考价无效。", 400);
  }
  if ((body.action === "grant" || body.action === "revoke") && (typeof body.studioId !== "string" ||
      !parseActiveStudioId(body.studioId) || (body.source !== "internal" && body.source !== "subscription"))) {
    return jsonError("INVALID_INPUT", "工作室或授权类型无效。", 400);
  }
  if (body.action === "grant" && (body.plan !== "professional" && body.plan !== "business" ||
      (body.source === "subscription" || body.endsAt != null) &&
      (typeof body.endsAt !== "string" || !Number.isFinite(Date.parse(body.endsAt))))) {
    return jsonError("INVALID_INPUT", "请选择套餐并填写有效的到期时间。", 400);
  }
  return platformMembership(body.action, body);
}

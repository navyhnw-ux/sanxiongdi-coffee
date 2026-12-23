import { parseActiveStudioId } from "@/lib/active-studio";
import { jsonError, jsonOk } from "@/lib/api";
import { isSameOriginMutation } from "@/lib/same-origin";
import { verifiedStudioUser } from "@/lib/studio-auth-v3";

async function platformMembership(action: string, payload: Record<string, unknown>) {
  const auth = await verifiedStudioUser();
  if (!auth.ok) return auth.response;
  const { supabase } = auth;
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

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("FORBIDDEN", "请求来源无效。", 403);
  const input: unknown = await request.json().catch(() => null);
  if (!input || typeof input !== "object" || Array.isArray(input)) return jsonError("INVALID_INPUT", "操作无效。", 400);
  const body = input as Record<string, unknown>;
  const { action, source, plan, endsAt, coreWrite, counter, storefront, memberLimit, priceMinor } = body;

  // Only pass the fields belonging to the requested RPC operation.
  switch (action) {
    case "setTrialDays":
      if (!inRange(body.trialDays, 0, 90)) return jsonError("INVALID_INPUT", "试用须为 0 至 90 天。", 400);
      return platformMembership(action, { trialDays: body.trialDays });
    case "setInviteHours":
      if (!inRange(body.inviteHours, 1, 168)) return jsonError("INVALID_INPUT", "邀请有效期须为 1 至 168 小时。", 400);
      return platformMembership(action, { inviteHours: body.inviteHours });
    case "setPlan": {
      if (typeof plan !== "string" || !["free", "lite", "professional", "business"].includes(plan) ||
          [coreWrite, counter, storefront].some((value) => typeof value !== "boolean")) {
        return jsonError("INVALID_INPUT", "套餐配置无效。", 400);
      }
      if ((memberLimit !== undefined && !inRange(memberLimit, 1, 10000)) ||
          (priceMinor != null && !inRange(priceMinor, 0, 100000000))) {
        return jsonError("INVALID_INPUT", "套餐成员额度或人民币参考价无效。", 400);
      }
      // Omitted price preserves the existing value. Explicit null clears it.
      return platformMembership(action, {
        plan, coreWrite, counter, storefront,
        ...(memberLimit !== undefined && { memberLimit }),
        ...(priceMinor !== undefined && { priceMinor }),
      });
    }
    case "grant":
    case "revoke": {
      const studioId = parseActiveStudioId(typeof body.studioId === "string" ? body.studioId : null);
      if (!studioId || (source !== "internal" && source !== "subscription")) {
        return jsonError("INVALID_INPUT", "工作室或授权类型无效。", 400);
      }
      if (action === "revoke") return platformMembership(action, { studioId, source });
      if (plan !== "lite" && plan !== "professional" && plan !== "business") return jsonError("INVALID_INPUT", "请选择有效套餐。", 400);
      if (source === "internal" && endsAt == null) return platformMembership(action, { studioId, source, plan, endsAt: null });
      const expiry = typeof endsAt === "string" ? Date.parse(endsAt) : NaN;
      if (!Number.isFinite(expiry) || expiry <= Date.now()) return jsonError("INVALID_INPUT", "到期时间须晚于当前时间。", 400);
      return platformMembership(action, { studioId, source, plan, endsAt: new Date(expiry).toISOString() });
    }
    default:
      return jsonError("INVALID_INPUT", "操作无效。", 400);
  }
}

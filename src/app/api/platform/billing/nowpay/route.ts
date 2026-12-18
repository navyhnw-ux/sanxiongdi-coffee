import { jsonError, jsonOk } from "@/lib/api";
import { isSameOriginMutation } from "@/lib/same-origin";
import { verifiedStudioUser } from "@/lib/studio-auth-v3";
import { nowpayQueryConfig, paidPlan, runNowpayProbe } from "@/services/billing/nowpay-probe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("FORBIDDEN", "请求来源无效。", 403);
  const auth = await verifiedStudioUser();
  if (!auth.ok) return auth.response;
  const { data: admin, error } = await auth.supabase.rpc("platform_access_v2");
  if (error) return jsonError("AUTH_UNAVAILABLE", "暂时无法确认平台权限。", 503);
  if (admin !== true) return jsonError("FORBIDDEN", "仅平台管理员可使用隔离支付探针。", 403);
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return jsonError("INVALID_INPUT", "请选择套餐与查询类型。", 400);
  const input = body as Record<string, unknown>;
  const plan = paidPlan(input.plan);
  if (!plan || (input.kind !== "catalog" && input.kind !== "own-entitlement") ||
    Object.keys(input).some(k => k !== "plan" && k !== "kind")) return jsonError("INVALID_INPUT", "无效参数。", 400);
  const config = nowpayQueryConfig();
  if (!config || (input.kind === "own-entitlement" && !config.consultEnabled)) {
    return jsonError("NOWPAY_DISABLED", "隔离支付查询尚未授权配置。", 503);
  }
  try {
    const result = await runNowpayProbe(config, plan, input.kind === "own-entitlement" ? auth.user.id : undefined);
    const response = jsonOk(result);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    return jsonError("NOWPAY_UNAVAILABLE", "暂时无法核验支付服务结果，不会修改会员权限。", 503);
  }
}

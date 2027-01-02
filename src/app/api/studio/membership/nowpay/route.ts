import { syncVerifiedConsult } from "@/services/billing/nowpay-sync";
import { jsonError, jsonOk } from "@/lib/api";
import { isSameOriginMutation } from "@/lib/same-origin";
import { verifiedActiveStudio } from "@/lib/studio-auth-v3";
import { checkoutSelection } from "@/domain/billing/checkout-selection";
import { nowpayQueryConfig, runNowpayProbe } from "@/services/billing/nowpay-probe";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("FORBIDDEN", "请求来源无效。", 403);
  const context = await verifiedActiveStudio();
  if (!context.ok) return context.response;
  if (context.active.role !== "owner" || request.headers.get("x-expected-studio-id") !== context.active.studioId) {
    return jsonError("FORBIDDEN", "请以当前工作室所有者身份查询。", 403);
  }
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonError("INVALID_INPUT", "请选择套餐和周期。", 400);
  }
  const input = body as Record<string, unknown>;
  const selection = checkoutSelection(input.plan, input.period);
  if (!selection || Object.keys(input).some(key => key !== "plan" && key !== "period")) {
    return jsonError("INVALID_INPUT", "请选择套餐和周期。", 400);
  }
  const config = nowpayQueryConfig();
  if (!config) return jsonError("NOWPAY_DISABLED", "支付平台查询暂未开放。", 503);
  try {
    const catalog = await runNowpayProbe(config, selection.plan);
    const offer = "offers" in catalog && catalog.offers?.find(item => item.period === selection.period);
    const verified = "status" in catalog && catalog.status === "enabled" && !!offer && offer.matches;
    const consult = verified && config.consultEnabled
      ? await runNowpayProbe(config, selection.plan, context.user.id)
      : null;
    const entitlement = consult && "decision" in consult ? consult.decision : null;
    // An inquiry is not a purchase attempt. A pending binding would block Stripe indefinitely.
    const sync = entitlement?.kind === "active" && config.ids
      ? await syncVerifiedConsult(context.supabase, context.user.id, context.active.studioId,
          selection.plan, config.ids[selection.plan], entitlement) : null;
    const response = jsonOk({
      offerVerified: verified,
      entitlement, sync,
    });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    return jsonError("NOWPAY_UNAVAILABLE", "暂时无法核对支付宝商品或用户权益。", 503);
  }
}

import { jsonError } from "@/lib/api";
import { wechatPayHook } from "@/domain/mp/wechat-pay";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** 通知入口只说明支付未开通。不验签、不入账、不返回成功。 */
export async function POST() {
  const hook = wechatPayHook();
  return jsonError("PAYMENT_NOT_CONFIGURED", hook.reason, 501, {
    provider: hook.provider,
    implemented: hook.implemented,
    paymentStatus: hook.paymentStatus,
  });
}

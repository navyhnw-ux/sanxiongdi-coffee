import { mpErr, type MpResult } from "./types";

/**
 * 微信支付只留服务端钩子形状。
 * 没有商户号、APIv3 密钥和平台证书，不能验签，也不能把订单记成已支付。
 */
export type WechatPayHook = {
  provider: "wechat_pay";
  implemented: false;
  paymentStatus: "offline_pending";
  reason: string;
};

export type WechatPayNotificationEnvelope = {
  id: string;
  create_time: string;
  event_type: string;
  resource_type: string;
  resource: {
    algorithm: string;
    ciphertext: string;
    nonce: string;
    associated_data?: string;
  };
};

export function wechatPayHook(): WechatPayHook {
  return {
    provider: "wechat_pay",
    implemented: false,
    paymentStatus: "offline_pending",
    reason: "微信支付尚未开通。未配置商户号、APIv3 密钥和平台证书，订单保持线下待确认，不会记为已支付。",
  };
}

export function rejectUnconfiguredWechatPayNotification(): MpResult<never> {
  return mpErr("PAYMENT_NOT_CONFIGURED", wechatPayHook().reason);
}

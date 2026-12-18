export type PaymentTone = "pending" | "warning" | "danger" | "neutral";

export type PaymentCopy = {
  tone: PaymentTone;
  title: string;
  detail: string;
  allowPay: false;
};

/** 客户端不发起支付，也不把任何状态画成微信支付成功。 */
export function describePayment(status: string, serverLabel?: string): PaymentCopy {
  const code = status.trim().toLowerCase();
  if (code === "offline_pending" || code === "unpaid" || code === "pending") {
    return {
      tone: "pending",
      title: "未付款 · 待商家确认",
      detail: "微信支付尚未开通。提交订单不会变成已支付，请等待商家确认。",
      allowPay: false,
    };
  }
  if (code === "cancelled" || code === "canceled") {
    return {
      tone: "neutral",
      title: "已取消",
      detail: "这笔订单已取消，没有完成微信支付。",
      allowPay: false,
    };
  }
  if (code === "failed" || code === "pay_failed") {
    return {
      tone: "danger",
      title: "支付未完成",
      detail: "没有确认收到款项。请不要对这笔订单重复发起支付。",
      allowPay: false,
    };
  }
  if (code === "timeout" || code === "expired") {
    return {
      tone: "warning",
      title: "支付已超时",
      detail: "没有确认收到款项。如需购买请重新下单，不要对同一笔重复支付。",
      allowPay: false,
    };
  }
  if (code === "refund_pending" || code === "refunded" || code === "refund") {
    return {
      tone: "warning",
      title: serverLabel?.trim() || "退款状态待核对",
      detail: "退款以服务端记录为准。当前没有在线退款入口。",
      allowPay: false,
    };
  }
  if (code === "paid" || code === "success" || code === "pay_success") {
    return {
      tone: "warning",
      title: "服务端标记为已支付",
      detail: "本小程序没有接入微信支付，不能把这个状态当成微信收款成功。请与商家核对。",
      allowPay: false,
    };
  }
  return {
    tone: "warning",
    title: "支付状态待核对",
    detail: serverLabel?.trim()
      ? `服务端说明：${serverLabel.trim()}。未识别的状态不会显示为支付成功。`
      : "未识别的支付状态不会显示为支付成功。微信支付尚未开通。",
    allowPay: false,
  };
}

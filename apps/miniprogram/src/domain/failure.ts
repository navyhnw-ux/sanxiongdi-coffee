export type FailureGuide = {
  retryable: boolean;
  message: string;
};

/** 把接口失败说成业务原因。不把 503 或未付款说成成功。 */
export function explainFailure(code: string, serverMessage?: string): FailureGuide {
  const message = serverMessage?.trim();
  switch (code) {
    case "NETWORK":
      return { retryable: true, message: "网络异常，请重试" };
    case "TIMEOUT":
      return { retryable: true, message: "请求超时，请重试" };
    case "CATALOG_UNAVAILABLE":
    case "TRACE_UNAVAILABLE":
    case "SERVICE_UNAVAILABLE":
      return { retryable: true, message: message || "服务暂不可用，请稍后重试" };
    case "INSUFFICIENT_STOCK":
      return { retryable: false, message: message || "库存不足，请减少数量后再试" };
    case "PRODUCT_UNAVAILABLE":
      return { retryable: false, message: message || "商品已下架，不能购买" };
    case "UNAUTHENTICATED":
    case "SESSION_EXPIRED":
      return { retryable: false, message: "请先登录后再继续" };
    case "PRICE_CHANGED":
      return { retryable: true, message: "价格已按服务端更新，请核对最新应付金额后再提交" };
    case "IDEMPOTENCY_MISMATCH":
      return { retryable: false, message: "这次提交和上一次不是同一笔订单，请先核对订单列表" };
    case "PAYMENT_NOT_CONFIGURED":
      return { retryable: false, message: "微信支付尚未开通。订单仍是待商家确认，没有支付成功。" };
    default:
      if (message && !/^\d{3}$/.test(message)) return { retryable: false, message };
      return { retryable: true, message: "请求没有完成，请重试" };
  }
}

export function fulfillmentNote(status: string): string {
  switch (status) {
    case "待商家确认":
      return "商家确认前可以取消。没有微信支付，也没有在线退款。";
    case "已确认，待发货":
    case "部分发货":
      return "等商家发货或补发。到店自提没有单独确认。";
    case "已发货":
      return "去物流页看承运商和运单号。没有轨迹就还不能当已送达。";
    case "已取消":
      return "订单已取消。没有完成微信支付。";
    default:
      return "履约进度以服务端订单状态为准。";
  }
}

export function serverTotalWins(clientMinor: number, serverMinor: number): { changed: boolean; minor: number } {
  return { changed: clientMinor !== serverMinor, minor: serverMinor };
}

export type SubmitOutcome = "reload-quote" | "sign-in" | "check-orders" | "unconfirmed";

/** 登录失效和报价拒绝不能写成“也许已经下单”。断网才保持不确定。 */
export function submitOutcome(code: string): SubmitOutcome {
  if (code === "PRICE_CHANGED" || code === "INSUFFICIENT_STOCK" || code === "PRODUCT_UNAVAILABLE" || code === "ADDRESS_REQUIRED") {
    return "reload-quote";
  }
  if (code === "UNAUTHENTICATED" || code === "SESSION_EXPIRED") return "sign-in";
  if (code === "IDEMPOTENCY_MISMATCH") return "check-orders";
  return "unconfirmed";
}

export type SubmitGate = "busy" | "reopen" | "login" | "stale-cart" | "ready" | "blocked";

export function gateCheckout(input: {
  inFlight: boolean;
  completed: boolean;
  loggedIn: boolean;
  hasAttempt: boolean;
  cartMatchesQuote: boolean;
  sellable: boolean;
  hasAddress: boolean;
}): SubmitGate {
  if (input.inFlight) return "busy";
  if (input.completed) return "reopen";
  if (!input.loggedIn) return "login";
  if (input.hasAttempt) return "ready";
  if (!input.cartMatchesQuote) return "stale-cart";
  if (!input.sellable || !input.hasAddress) return "blocked";
  return "ready";
}

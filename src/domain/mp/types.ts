/** 小程序 BFF 领域类型。与 Web 订单状态机分开，避免改现有口径。 */

export type Availability = "in_stock" | "out_of_stock";

export type ExternalOrderStatus =
  | "待商家确认"
  | "已确认，待发货"
  | "部分发货"
  | "已发货"
  | "已取消";

/** V1 不接微信支付。只记录线下待确认，没有“已支付”。 */
export type PaymentStatus = "offline_pending";

export type MpErrorCode =
  | "INVALID_INPUT"
  | "UNAUTHENTICATED"
  | "SESSION_EXPIRED"
  | "WX_LOGIN_FAILED"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "IDEMPOTENCY_MISMATCH"
  | "PRICE_CHANGED"
  | "RATE_LIMITED"
  | "PRODUCT_UNAVAILABLE"
  | "INSUFFICIENT_STOCK"
  | "ADDRESS_REQUIRED"
  | "PAYMENT_NOT_CONFIGURED"
  | "CONFLICT";

export type MpResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: { code: MpErrorCode; message: string; details?: unknown } };

export function mpOk<T>(value: T): MpResult<T> {
  return { ok: true, value };
}

export function mpErr<T>(
  code: MpErrorCode,
  message: string,
  details?: unknown,
): MpResult<T> {
  return details === undefined
    ? { ok: false, error: { code, message } }
    : { ok: false, error: { code, message, details } };
}

export function mpHttpStatus(code: MpErrorCode): number {
  switch (code) {
    case "UNAUTHENTICATED":
    case "SESSION_EXPIRED":
    case "WX_LOGIN_FAILED":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "IDEMPOTENCY_MISMATCH":
    case "PRICE_CHANGED":
    case "CONFLICT":
      return 409;
    case "PRODUCT_UNAVAILABLE":
    case "INSUFFICIENT_STOCK":
      return 422;
    case "PAYMENT_NOT_CONFIGURED":
      return 501;
    case "RATE_LIMITED":
      return 429;
    default:
      return 400;
  }
}

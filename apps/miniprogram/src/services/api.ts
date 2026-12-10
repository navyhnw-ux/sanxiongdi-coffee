import Taro from "@tarojs/taro";
import { explainFailure } from "../domain/failure";
import { clearSession, loadSession, saveSession, type MpSession } from "./session";

export type Availability = "in_stock" | "out_of_stock";

export type CatalogItem = {
  productId: string;
  name: string;
  nameEn?: string;
  menuLabel: string;
  bakeLevel?: string;
  priceFromText: string;
  priceLabel?: string;
  priceKind?: string;
  availability?: Availability;
};

export type SkuItem = {
  skuId: string;
  name: string;
  netWeightGrams: number;
  unitLabel: string;
  priceText: string;
  priceKind: string;
  minOrderQty: number;
  availability?: Availability;
};

export type ProductDetail = CatalogItem & {
  description?: string;
  skus: SkuItem[];
};

export type HomeContent = {
  menuLabel: string;
  title: string;
  story: string;
  prebakeNote: string;
  guidance: string;
  blocks: Array<{ id: string; title: string }>;
  products: CatalogItem[];
};

export type AddressItem = {
  id: string;
  name: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  detail: string;
  isDefault: boolean;
};

export type PreviewLine = {
  skuId: string;
  name: string;
  productName: string;
  quantity: number;
  unitPriceText: string;
  lineTotalText: string;
  availability: Availability;
};

export type PreviewValue = {
  menuLabel?: string;
  lines: PreviewLine[];
  subtotalText: string;
  shippingFeeText: string;
  shippingNote?: string;
  totalMinor: number;
  totalText: string;
  sellable: boolean;
  issues: Array<{ skuId: string; message: string }>;
};

export type PublicOrder = {
  id: string;
  code: string;
  externalStatus: string;
  publicStage: string;
  stages?: Array<{ label: string; reached: boolean }>;
  guidance?: string;
  paymentStatus: string;
  paymentStatusLabel: string;
  items: PreviewLine[];
  subtotalText: string;
  shippingFeeText: string;
  totalText: string;
  buyerNote?: string;
  address: {
    name: string;
    phone: string;
    province: string;
    city: string;
    district: string;
    detail: string;
  };
  timeline: Array<{ at: string; label: string }>;
  createdAt: string;
  demo: true;
};

type ErrorBody = {
  code: string;
  message: string;
  details?: { totalMinor?: number; totalText?: string };
};

export class ApiError extends Error {
  readonly code: string;
  readonly details?: ErrorBody["details"];

  constructor(code: string, message: string, details?: ErrorBody["details"]) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

function apiBase(): string {
  return TARO_APP_API_BASE.replace(/\/$/, "");
}

const pendingRefreshes = new Map<string, Promise<boolean>>();

async function rotateSession(current: MpSession): Promise<boolean> {
  try {
    const response = await Taro.request({
      url: `${apiBase()}/api/mp/v1/auth/refresh`,
      method: "POST",
      data: { refreshToken: current.refreshToken },
      header: { "content-type": "application/json" },
    });
    const body = response.data as { ok?: boolean; value?: MpSession } | null;
    if (loadSession()?.session !== current.session) return false;
    if (response.statusCode === 401) {
      clearSession();
      return false;
    }
    if (response.statusCode >= 400 || !body?.ok || !body.value ||
        body.value.account?.id !== current.account.id) return false;
    saveSession(body.value);
    return true;
  } catch {
    return false;
  }
}

function refreshSession(sent: MpSession): Promise<boolean> {
  const current = loadSession();
  if (!current || current.account.id !== sent.account.id || !current.refreshToken) {
    return Promise.resolve(false);
  }
  if (current.session !== sent.session) return Promise.resolve(true);
  const pending = pendingRefreshes.get(current.session);
  if (pending) return pending;
  const rotation = rotateSession(current).finally(() => pendingRefreshes.delete(current.session));
  pendingRefreshes.set(current.session, rotation);
  return rotation;
}

export async function api<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "DELETE";
    data?: unknown;
    auth?: boolean;
    idempotencyKey?: string;
    retried?: boolean;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  const session = options.auth === false ? null : loadSession();
  if (session) headers.authorization = `Bearer ${session.session}`;
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;
  let response: Taro.request.SuccessCallbackResult<unknown>;
  try {
    response = await Taro.request({
      url: `${apiBase()}${path}`,
      method: options.method ?? "GET",
      data: options.data,
      header: headers,
      timeout: 8000,
    });
  } catch (cause) {
    const text = cause instanceof Error
      ? cause.message
      : cause && typeof cause === "object" && "errMsg" in cause && typeof cause.errMsg === "string"
        ? cause.errMsg
        : "";
    const code = /timeout/i.test(text) ? "TIMEOUT" : "NETWORK";
    throw new ApiError(code, explainFailure(code).message);
  }
  const body = response.data as { ok?: boolean; value?: T; error?: ErrorBody } | null;
  if (response.statusCode === 503) {
    const code = body?.error?.code ?? "SERVICE_UNAVAILABLE";
    throw new ApiError(code, explainFailure(code, body?.error?.message).message, body?.error?.details);
  }
  if (
    !options.retried &&
    session &&
    (body?.error?.code === "SESSION_EXPIRED" || response.statusCode === 401)
  ) {
    const refreshed = await refreshSession(session);
    if (refreshed && loadSession()?.account.id === session.account.id) {
      return api<T>(path, { ...options, retried: true });
    }
  }
  if (!body?.ok || body.value === undefined) {
    const code = body?.error?.code ?? "REQUEST_FAILED";
    throw new ApiError(code, explainFailure(code, body?.error?.message).message, body?.error?.details);
  }
  return body.value;
}

export function newIdempotencyKey(prefix: string): string {
  const bytes = new Uint8Array(12);
  const cryptoRef = globalThis.crypto;
  if (cryptoRef?.getRandomValues) cryptoRef.getRandomValues(bytes);
  else bytes.forEach((_, index) => {
    bytes[index] = Math.floor(Math.random() * 256);
  });
  const hex = Array.from(bytes, (item) => item.toString(16).padStart(2, "0")).join("");
  return `${prefix}_${hex}`;
}

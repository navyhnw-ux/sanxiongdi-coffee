import Taro from "@tarojs/taro";
import { clearSession, loadSession, saveSession, type MpSession } from "./session";

export type Availability = "in_stock" | "out_of_stock";

export type CatalogItem = {
  productId: string;
  name: string;
  demo: true;
  demoLabel: string;
  category?: string;
  flavorTags?: string[];
  origin?: { country?: string; region?: string };
  process?: string;
  priceFromText: string;
  priceLabel?: string;
  availability: Availability;
};

export type SkuItem = {
  skuId: string;
  name: string;
  netWeightGrams: number;
  unitLabel: string;
  priceText: string;
  priceKind: string;
  availability: Availability;
  minOrderQty: number;
};

export type ProductDetail = CatalogItem & {
  description?: string;
  skus: SkuItem[];
};

export type HomeContent = {
  demo: true;
  demoLabel: string;
  title: string;
  story: string;
  blocks: Array<{ id: string; title: string; body: string }>;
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
  demo: true;
  demoLabel: string;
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

async function refreshSession(): Promise<boolean> {
  const current = loadSession();
  if (!current?.refreshToken) return false;
  try {
    const response = await Taro.request({
      url: `${apiBase()}/api/mp/v1/auth/refresh`,
      method: "POST",
      data: { refreshToken: current.refreshToken },
      header: { "content-type": "application/json" },
    });
    const body = response.data as { ok?: boolean; value?: MpSession };
    if (response.statusCode >= 400 || !body.ok || !body.value) {
      clearSession();
      return false;
    }
    saveSession(body.value);
    return true;
  } catch {
    return false;
  }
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
  if (options.auth !== false) {
    const session = loadSession();
    if (session) headers.authorization = `Bearer ${session.session}`;
  }
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;
  let response: Taro.request.SuccessCallbackResult<unknown>;
  try {
    response = await Taro.request({
      url: `${apiBase()}${path}`,
      method: options.method ?? "GET",
      data: options.data,
      header: headers,
    });
  } catch {
    throw new ApiError("NETWORK", "网络异常，请重试");
  }
  const body = response.data as { ok?: boolean; value?: T; error?: ErrorBody };
  if (
    !options.retried &&
    (body.error?.code === "SESSION_EXPIRED" || response.statusCode === 401) &&
    options.auth !== false
  ) {
    const refreshed = await refreshSession();
    if (refreshed) return api<T>(path, { ...options, retried: true });
  }
  if (!body.ok || body.value === undefined) {
    throw new ApiError(
      body.error?.code ?? "REQUEST_FAILED",
      body.error?.message ?? "请求失败",
      body.error?.details,
    );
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

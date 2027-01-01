import Taro from "@tarojs/taro";
import { currentStorefront, storefrontStorageKey } from "./storefront";

const KEY = "mp-session-v1";

export type MpAccount = {
  id: string;
  kind: "consumer";
  nickname: string | null;
  preview: boolean;
  b2bStatus?: string;
};

export type MpSession = {
  session: string;
  refreshToken: string;
  expiresAt: string;
  account: MpAccount;
};

export function isConsumerSession(value: unknown): value is MpSession {
  const parsed = value as Partial<MpSession> | null;
  return typeof parsed?.session === "string" && /^mps_[a-zA-Z0-9_-]+$/.test(parsed.session) &&
    typeof parsed.refreshToken === "string" && /^mpr_[a-zA-Z0-9_-]+$/.test(parsed.refreshToken) &&
    typeof parsed.expiresAt === "string" && Number.isFinite(Date.parse(parsed.expiresAt)) &&
    parsed.account?.kind === "consumer" && typeof parsed.account.id === "string" &&
    parsed.account.id.length > 0 && typeof parsed.account.preview === "boolean";
}

export function loadSession(storefront = currentStorefront()): MpSession | null {
  try {
    const raw = Taro.getStorageSync(storefrontStorageKey(KEY, storefront)) as string;
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isConsumerSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSession(session: MpSession, storefront = currentStorefront()): void {
  if (!isConsumerSession(session)) throw new Error("登录信息无效，请重新登录。");
  Taro.setStorageSync(storefrontStorageKey(KEY, storefront), JSON.stringify(session));
}

export function clearSession(storefront = currentStorefront()): void {
  Taro.removeStorageSync(storefrontStorageKey(KEY, storefront));
}

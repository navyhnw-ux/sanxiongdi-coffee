import Taro from "@tarojs/taro";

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

export function loadSession(): MpSession | null {
  try {
    const raw = Taro.getStorageSync(KEY) as string;
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MpSession;
    if (!parsed || typeof parsed.session !== "string" || !parsed.session.startsWith("mps_") ||
        typeof parsed.account?.id !== "string" || !parsed.account.id ||
        typeof parsed.refreshToken !== "string" || !parsed.refreshToken.startsWith("mpr_")) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(session: MpSession): void {
  Taro.setStorageSync(KEY, JSON.stringify(session));
}

export function clearSession(): void {
  Taro.removeStorageSync(KEY);
}

import Taro from "@tarojs/taro";
import { api } from "./api";
import { currentStorefront } from "./storefront";
import { loadSession, saveSession, type MpSession } from "./session";

/**
 * wx.login 形状的适配器。客户端不持有 AppID / AppSecret。
 * H5 预览应使用预览登录；这里只在微信环境把 code 交给服务端。
 */
const signingIn = new Map<string | null, Promise<MpSession>>();

export function loginWithWxCode(): Promise<MpSession> {
  const storefront = currentStorefront();
  const pending = signingIn.get(storefront);
  if (pending) return pending;
  const attempt = exchangeCode(storefront).finally(() => signingIn.delete(storefront));
  signingIn.set(storefront, attempt);
  return attempt;
}

async function exchangeCode(storefront: string | null): Promise<MpSession> {
  const previous = loadSession(storefront)?.session;
  const login = await Taro.login({ timeout: 8000 }).catch(() => {
    throw new Error("微信暂时无法登录，请检查网络并重试。");
  });
  if (storefront !== currentStorefront()) throw new Error("当前店铺已切换，请重新登录。");
  if (!login.code) {
    throw new Error("微信没有返回 code。H5 预览请使用预览登录。");
  }
  const value = await api<MpSession>("/api/mp/v1/auth/wx-login", {
    method: "POST",
    data: { code: login.code },
    auth: false,
    storefront,
  });
  if (storefront !== currentStorefront() || loadSession(storefront)?.session !== previous) {
    throw new Error("店铺或账号已切换，请重新登录。");
  }
  if (value?.account?.preview !== false) throw new Error("未取得正式微信身份，请重新登录。");
  saveSession(value, storefront);
  return value;
}

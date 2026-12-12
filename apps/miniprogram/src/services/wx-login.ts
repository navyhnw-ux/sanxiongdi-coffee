import Taro from "@tarojs/taro";
import { api } from "./api";
import { currentStorefront } from "./storefront";
import { saveSession, type MpSession } from "./session";

/**
 * wx.login 形状的适配器。客户端不持有 AppID / AppSecret。
 * H5 预览应使用预览登录；这里只在微信环境把 code 交给服务端。
 */
export async function loginWithWxCode(): Promise<MpSession> {
  const storefront = currentStorefront();
  const login = await Taro.login();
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
  saveSession(value, storefront);
  return value;
}

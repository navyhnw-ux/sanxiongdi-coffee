import { mpErr, mpOk, type MpResult } from "./types";

export type WxIdentity = {
  openid: string;
  unionid?: string;
  /** 只留在服务端，禁止放进响应。 */
  sessionKey: string;
};

export type WxLoginEnv = {
  appId?: string;
  appSecret?: string;
};

/**
 * code2session 适配器。没有 AppID / AppSecret 时直接失败，不访问微信，也不编造 AppID。
 */
export async function exchangeWechatCode(
  code: string,
  env: WxLoginEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<MpResult<WxIdentity>> {
  const trimmed = code.trim();
  if (!trimmed) {
    return mpErr("WX_LOGIN_FAILED", "缺少 wx.login 返回的 code");
  }
  const appId = env.appId?.trim();
  const appSecret = env.appSecret?.trim();
  if (!appId || !appSecret) {
    return mpErr(
      "WX_LOGIN_FAILED",
      "未配置微信 AppID / AppSecret，无法换取 openid",
    );
  }
  const url = new URL("https://api.weixin.qq.com/sns/jscode2session");
  url.searchParams.set("appid", appId);
  url.searchParams.set("secret", appSecret);
  url.searchParams.set("js_code", trimmed);
  url.searchParams.set("grant_type", "authorization_code");
  let payload: {
    openid?: string;
    unionid?: string;
    session_key?: string;
    errcode?: number;
    errmsg?: string;
  };
  try {
    const response = await fetchImpl(url);
    payload = (await response.json()) as typeof payload;
  } catch {
    return mpErr("WX_LOGIN_FAILED", "微信登录暂不可用");
  }
  if (!payload.openid || !payload.session_key || payload.errcode) {
    return mpErr("WX_LOGIN_FAILED", "微信 code 无效或已过期");
  }
  return mpOk({
    openid: payload.openid,
    unionid: payload.unionid,
    sessionKey: payload.session_key,
  });
}

export function previewAuthAllowed(env: {
  NODE_ENV?: string;
  MP_PREVIEW_AUTH?: string;
}): boolean {
  const flag = env.MP_PREVIEW_AUTH?.trim();
  if (flag === "0" || flag === "disabled") return false;
  if (flag === "1") return true;
  return env.NODE_ENV !== "production";
}

export function normalizePreviewSubject(raw: unknown): MpResult<string> {
  if (typeof raw !== "string") {
    return mpErr("INVALID_INPUT", "请填写预览身份");
  }
  const subject = raw.trim();
  if (!/^[A-Za-z0-9_-]{2,40}$/.test(subject)) {
    return mpErr("INVALID_INPUT", "预览身份须为 2–40 位字母、数字、下划线或连字符");
  }
  return mpOk(subject);
}

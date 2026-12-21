import { isIP } from "node:net";

export function approvedOrigin(raw) {
  if (typeof raw !== "string" || !raw.trim()) throw Error("缺少 HTTPS API 域名");
  const url = new URL(raw.trim());
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password ||
      url.port || url.pathname !== "/" || url.search || url.hash ||
      !host.includes(".") || host.endsWith(".") ||
      isIP(host.replace(/^\[|\]$/g, "")) ||
      /(^|\.)(localhost|invalid|example|test|local|internal|onion)$/.test(host) ||
      /(^|\.)example\.(com|net|org)$/.test(host)) {
    throw Error("正式候选要求真实 HTTPS origin，不得包含占位域名、地址、凭据、路径或端口");
  }
  return url.origin;
}

export function releaseConfig(env, appid) {
  const channel = env.MP_RELEASE_CHANNEL;
  if (channel !== "experience" && channel !== "production") throw Error("必须明确选择 experience 或 production");
  const missing = ["TARO_APP_API_BASE", "MP_APPROVED_API_ORIGIN", "MP_APPROVED_APPID"]
    .filter(name => !env[name]?.trim());
  if (missing.length) throw Error("缺少体验或发布配置 " + missing.join("、"));
  const origin = approvedOrigin(env.TARO_APP_API_BASE);
  if (origin !== approvedOrigin(env.MP_APPROVED_API_ORIGIN)) throw Error("构建 HTTPS 域名与运营确认的域名不一致");
  if (!/^wx[0-9a-f]{16}$/.test(appid) || appid !== env.MP_APPROVED_APPID) throw Error("AppID 未经核对");
  if (channel === "production" && origin !== "https://app.tbcoffeeos.com") throw Error("正式候选必须使用正式 API 域名");
  if (channel === "experience" && origin === "https://app.tbcoffeeos.com") throw Error("体验候选不得使用正式 API 域名");
  return { channel, origin, appid };
}

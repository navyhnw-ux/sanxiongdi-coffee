import { manageTracePublication, tracePublicationRoute } from "./trace-publication.ts";
import { handleMerchantCatalog, handleMerchantOrders, isMerchantCatalogRoute, isMerchantOrderRoute } from "./merchant.ts";
import { readPublicCatalog } from "./catalog.ts";
import { handleCommerce, isCommerceRoute } from "./commerce.ts";

type Env = (name: string) => string | undefined;

type Scope = { id: string; studio_id: string; owner_id: string };
type Session = Omit<Scope, "id"> & {
  account_id: string;
  storefront_id: string;
  expires_at: string;
};
type Account = { id: string; nickname: string | null; preview_subject: string | null };

const consumerToken = /^mps_[A-Za-z0-9_-]{32}$/;
const refreshToken = /^mpr_[A-Za-z0-9_-]{32}$/;
const jwtToken = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const storefrontId = /^[A-Za-z0-9_-]{1,96}$/;
const userId = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const headers = { "Cache-Control": "no-store" };

function ok(value: unknown) {
  return Response.json({ ok: true, value }, { headers });
}

function error(status: number, code: string, message: string) {
  return Response.json({ ok: false, error: { code, message } }, { status, headers });
}

function unauthorized() {
  return error(401, "UNAUTHENTICATED", "请先登录");
}

function forbidden() {
  return error(403, "FORBIDDEN", "当前身份不能访问此工作室的商家操作");
}

function configuredKey(env: Env, variable: string, prefix: string): string {
  const keys = JSON.parse(env(variable) ?? "{}") as { default?: unknown } | null;
  if (typeof keys?.default !== "string" || !keys.default.startsWith(prefix)) {
    throw new Error("Gateway API key is unavailable");
  }
  return keys.default;
}

async function hashToken(token: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

type IssuedAccount = {
  account_id: string; nickname: string | null; preview_subject: string | null; expires_at: string;
};

function makeToken(prefix: "mps" | "mpr") {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return `${prefix}_${btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_")}`;
}

async function readBody(request: Request, limit = 2048): Promise<Record<string, unknown> | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let length = 0;
  let raw = "";
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > limit) {
        await reader.cancel();
        return null;
      }
      raw += decoder.decode(chunk.value, { stream: true });
    }
    const value = JSON.parse(raw + decoder.decode());
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function publicAccount(id: string, nickname: string | null, preview: boolean) {
  return { id, kind: "consumer", b2bStatus: "none", nickname, preview };
}

async function exchangeIdentity(
  env: Env, fetchImpl: typeof fetch, code: string, nickname: unknown, storeId: string | undefined | null,
  claim: () => Promise<Response | null>,
): Promise<{ args: Record<string, unknown> } | { response: Response }> {
  const appId = env("WECHAT_APPID")?.trim();
  const appSecret = env("WECHAT_APPSECRET")?.trim();
  if (!appId || !appSecret || (storeId !== null && (!storeId || !storefrontId.test(storeId)))) {
    return { response: error(503, "WX_LOGIN_NOT_CONFIGURED", "微信登录尚未配置") };
  }
  const limited = await claim();
  if (limited) return { response: limited };
  const url = new URL("https://api.weixin.qq.com/sns/jscode2session");
  url.search = new URLSearchParams({
    appid: appId, secret: appSecret, js_code: code, grant_type: "authorization_code",
  }).toString();
  const response = await fetchImpl(url, {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("WeChat exchange unavailable");

  const identity = await response.json() as { openid?: unknown; unionid?: unknown; errcode?: unknown };
  if (identity.errcode || typeof identity.openid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(identity.openid)) {
    return { response: error(401, "WX_LOGIN_FAILED", "微信 code 无效或已过期") };
  }
  return { args: {
    p_storefront_id: storeId, p_app_id: appId, p_openid: identity.openid,
    p_unionid: typeof identity.unionid === "string" && identity.unionid.length <= 128 ? identity.unionid : null,
    p_nickname: typeof nickname === "string" ? nickname.trim().slice(0, 40) || null : null,
  } };
}

function dataApi(env: Env, fetchImpl: typeof fetch) {
  const base = new URL(env("SUPABASE_URL") ?? "");
  if (base.protocol !== "https:" || base.username || base.password) throw new Error("Invalid project URL");
  const secret = configuredKey(env, "SUPABASE_SECRET_KEYS", "sb_secret_");

  async function request(path: string, init: RequestInit) {
    return fetchImpl(new URL(path, base), {
      ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000),
    });
  }

  async function rows<T>(table: string, select: string, filters: Record<string, string>, limit = 2): Promise<T[]> {
    const query = new URLSearchParams({ select, ...filters, limit: String(limit) });
    const response = await request(`/rest/v1/${table}?${query}`, { headers: { apikey: secret } });
    if (!response.ok) throw new Error("Gateway data lookup failed");
    const data = await response.json() as T[];
    if (!Array.isArray(data) || data.length > limit) throw new Error("Unexpected gateway row count");
    return data;
  }

  return {
    rows,
    async row<T>(table: string, select: string, filters: Record<string, string>): Promise<T | null> {
      const result = await rows<T>(table, select, filters);
      if (result.length > 1) throw new Error("Unexpected gateway row count");
      return result[0] ?? null;
    },
    async rpc<T>(name: string, parameters: Record<string, unknown>): Promise<T> {
      const response = await request(`/rest/v1/rpc/${name}`, {
        method: "POST",
        headers: { apikey: secret, "Content-Type": "application/json" },
        body: JSON.stringify(parameters),
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => null) as { message?: unknown } | null;
        throw new Error(typeof detail?.message === "string" ? detail.message : "Gateway RPC failed");
      }
      return await response.json() as T;
    },
    async authPost(path: "otp" | "verify", body: Record<string, unknown>) {
      return request("/auth/v1/" + path, {
        method: "POST",
        headers: { apikey: configuredKey(env, "SUPABASE_PUBLISHABLE_KEYS", "sb_publishable_"), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    },
    async verifyMerchant(token: string): Promise<string | null> {
      const publishable = configuredKey(env, "SUPABASE_PUBLISHABLE_KEYS", "sb_publishable_");
      const response = await request("/auth/v1/user", {
        headers: { apikey: publishable, Authorization: `Bearer ${token}` },
      });
      if ([400, 401, 403].includes(response.status)) return null;
      if (!response.ok) throw new Error("Auth verification failed");
      const data = await response.json() as { id?: string };
      return typeof data.id === "string" && userId.test(data.id) ? data.id : null;
    },
  };
}

async function claimPublicRequest(api: ReturnType<typeof dataApi>, action: "trace_lookup" | "wechat_code_exchange") {
  const result = await api.rpc<{ allowed: boolean; retryAfter: number }>("mp_claim_public_rate_slot", { p_action: action });
  if (result?.allowed === true) return null;
  if (result?.allowed !== false || !Number.isInteger(result.retryAfter) ||
      result.retryAfter < 1 || result.retryAfter > 60) throw new Error("Invalid gateway rate budget result");
  const limited = error(429, "RATE_LIMITED", "请求过于频繁，请稍后再试");
  limited.headers.set("Retry-After", String(result.retryAfter));
  return limited;
}

// Staff identity is never derived from a retail session or a caller-supplied email.
// Only the edge process can resolve the private mapping. Every login still needs
// a fresh WeChat code and the bound mailbox's ordinary Supabase OTP.
async function staffWechat(request: Request, env: Env, fetchImpl: typeof fetch) {
  const app = env("WECHAT_APPID")?.trim();
  if (env("MP_STAFF_WECHAT_ENABLED") !== "1" || !app || !/^wx[0-9a-f]{16}$/.test(app) || !env("WECHAT_APPSECRET")?.trim())
    return error(503, "WX_NOT_READY", "员工微信登录尚未开通，请使用邮箱登录。");
  const input = await readBody(request);
  const action = input?.action;
  const login = action === "send" || action === "verify";
  if (!login && action !== "bind" && action !== "unbind" && action !== "status")
    return error(400, "INVALID_INPUT", "不支持的微信认证操作。");
  if (action === "verify" && (typeof input?.otp !== "string" || !/^\d{6}$/.test(input.otp)))
    return error(400, "INVALID_INPUT", "请输入 6 位邮件验证码。");
  const api = dataApi(env, fetchImpl);
  let actor: string | null = null;
  let session: string | null = null;
  if (!login) {
    const token = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    if (!token || token.length > 8192 || !jwtToken.test(token)) return unauthorized();
    actor = await api.verifyMerchant(token);
    if (!actor) return unauthorized();
    // Only inspect claims of the exact access token already validated by Auth.
    const part = token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/");
    const claims = JSON.parse(atob(part));
    if (claims.sub !== actor || !userId.test(claims.session_id)) return unauthorized();
    session = claims.session_id;
  }
  let subject: string | null = null;
  if (login || action === "bind") {
    if (typeof input?.code !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(input.code))
      return error(400, "WX_LOGIN_FAILED", "请重新获取微信授权。");
    const exchange = await exchangeIdentity(env, fetchImpl, input.code, null, null,
      () => claimPublicRequest(api, "wechat_code_exchange"));
    if ("response" in exchange) return exchange.response;
    subject = await hashToken(app + ":" + exchange.args.p_openid);
  }
  const lookup = () => api.rpc<{ linked?: boolean; id?: string; email?: string; error?: string }>("mp_staff_wechat_link", {
    p_action: login ? "resolve" : action, p_actor: actor, p_session: session, p_app_id: app, p_subject: subject,
  });
  const link = await lookup();
  if (link.error === "INVALID_SESSION") return unauthorized();
  if (link.error === "REAUTH_REQUIRED") return error(403, link.error, "请重新用邮箱登录后，在 10 分钟内管理绑定。");
  if (link.error === "LINK_CONFLICT") return error(409, link.error, "已有其他绑定，请先登录原账号解除绑定。");
  if (typeof link.linked !== "boolean") throw new Error("Binding unavailable");
  if (!login) return ok({ linked: link.linked });
  if (!link.linked || !link.id || !link.email)
    return error(409, "WX_NOT_BOUND", "请先用邮箱登录或注册，在工作室选择页绑定微信。");
  const verify = action === "verify";
  const reply = await api.authPost(verify ? "verify" : "otp", verify
    ? { type: "email", email: link.email, token: input?.otp }
    : { email: link.email, create_user: false });
  if (reply.status === 429) return error(429, "RATE_LIMITED", "操作频繁，请稍后重试。");
  if (!reply.ok) return verify && [400,403,422].includes(reply.status)
    ? error(400, "OTP_INVALID", "验证码无效或已过期，请使用最新邮件。")
    : error(503, "AUTH_UNAVAILABLE", "邮箱认证暂不可用，请稍后重试。");
  if (!verify) return ok({ verificationRequired: true });
  const issued = await reply.json();
  if (!issued.user?.email_confirmed_at || issued.user.id !== link.id || issued.user.email !== link.email ||
      !issued.access_token || !issued.refresh_token || !Number.isFinite(issued.expires_in) ||
      (await lookup()).id !== link.id) return unauthorized();
  return ok({ accessToken: issued.access_token, refreshToken: issued.refresh_token,
    expiresAt: Math.floor(Date.now()/1000) + issued.expires_in, email: link.email });
}

export function createGateway(env: Env, fetchImpl: typeof fetch = fetch, now: () => number = Date.now) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/(?:functions\/v1\/)?mp-gateway(?=\/|$)/, "");
    if (path === "/staff/wechat" && request.method === "POST") {
      try { return await staffWechat(request, env, fetchImpl); }
      catch { return error(503, "AUTH_UNAVAILABLE", "微信认证暂不可用，请用邮箱登录。"); }
    }
    const merchantAccess = /^\/merchant\/storefronts\/([A-Za-z0-9_-]{1,96})\/access$/.exec(path);
    const catalogMatch = /^\/catalog\/products(?:\/([A-Za-z0-9_-]{1,96}))?$/.exec(path);
    const catalogRead = request.method === "GET" && catalogMatch;
    const publicTrace = request.method === "GET" && /^\/trace\/([A-Za-z0-9_-]{22,32})$/.exec(path);
    const identityRead = request.method === "GET" && (path === "/me" || Boolean(merchantAccess));
    const identityWrite = request.method === "POST" &&
      ["/auth/wx-login", "/auth/refresh", "/auth/logout"].includes(path);
    const traceLotId = tracePublicationRoute(path, request.method);
    const merchantOrders = isMerchantOrderRoute(path, request.method);
    const merchantCatalog = isMerchantCatalogRoute(path, request.method);
    const commerce = isCommerceRoute(path, request.method);
    const consumerRead = path === "/me" || commerce;
    if (!identityRead && !identityWrite && !commerce && !catalogRead && !merchantOrders && !merchantCatalog && !publicTrace && !traceLotId) return error(404, "NOT_FOUND", "此云端功能尚不可用");

    const defaultStore = env("MP_WECHAT_STOREFRONT_ID")?.trim();
    const requestedStores = url.searchParams.getAll("storefront");
    const requestedStore = requestedStores[0];
    const publicStores = (env("MP_PUBLIC_STOREFRONT_IDS") ?? "").split(",").map((id) => id.trim());
    if ((catalogRead || publicTrace || consumerRead || identityWrite) && requestedStores.length > 0 &&
        (requestedStores.length !== 1 || !storefrontId.test(requestedStore) ||
          (requestedStore !== defaultStore && (requestedStore.startsWith("qa-") || !publicStores.includes(requestedStore))))) {
      return error(404, "NOT_FOUND", "未找到此店铺");
    }
    const selectedStore = requestedStore ?? defaultStore;

    // A QA-only deployment cannot serve public reads through another requested store.
    if ((catalogRead || publicTrace) && (defaultStore?.startsWith("qa-") || selectedStore?.startsWith("qa-"))) {
      const secret = env("MP_QA_PUBLIC_READ_KEY");
      if (!secret || !/^[a-f0-9]{64}$/.test(secret)) {
        return error(503, "QA_READ_UNAVAILABLE", "测试店铺访问尚未配置");
      }
      const provided = request.headers.get("x-mp-qa-read-key") ?? "";
      if (!/^[a-f0-9]{64}$/.test(provided)) {
        return error(403, "QA_READ_FORBIDDEN", "请从授权测试入口访问");
      }
      let mismatch = 0;
      for (let i = 0; i < secret.length; i++) mismatch |= secret.charCodeAt(i) ^ provided.charCodeAt(i);
      if (mismatch !== 0) return error(403, "QA_READ_FORBIDDEN", "请从授权测试入口访问");
    }

    const token = /^Bearer ([^ ]+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1];
    if ((identityRead || commerce || merchantOrders || merchantCatalog || traceLotId || path === "/auth/logout") &&
        (!token || token.length > 4096 || !(merchantAccess || merchantOrders || merchantCatalog || traceLotId ? jwtToken : consumerToken).test(token))) {
      return unauthorized();
    }

    try {
      if (publicTrace) {
        if (!selectedStore || !storefrontId.test(selectedStore)) {
          return error(503, "TRACE_UNAVAILABLE", "店铺追溯尚未配置");
        }
        const api = dataApi(env, fetchImpl);
        const limited = await claimPublicRequest(api, "trace_lookup");
        if (limited) return limited;
        const trace = await api.rpc<unknown>("mp_read_public_trace", {
          p_code_hash: await hashToken(publicTrace[1]), p_storefront_id: selectedStore,
        });
        return trace
          ? ok(trace)
          : error(404, "NOT_FOUND", "找不到已发布的咖啡档案，请核对包装追溯码");
      }
      if (catalogRead) {
        if (!selectedStore || !storefrontId.test(selectedStore)) {
          return error(503, "CATALOG_UNAVAILABLE", "店铺目录尚未配置");
        }
        return await readPublicCatalog(url, catalogRead[1], dataApi(env, fetchImpl), selectedStore);
      }
      if (identityWrite) {
        const api = dataApi(env, fetchImpl);
        if (path === "/auth/logout") {
          const tokenHash = await hashToken(token!);
          if (requestedStore) {
            const scope = await api.row<Session>("mp_customer_sessions", "storefront_id", {
              token_hash: `eq.${tokenHash}`, storefront_id: `eq.${requestedStore}`, revoked_at: "is.null",
            });
            if (scope?.storefront_id !== requestedStore) return unauthorized();
          }
          await api.rpc<boolean>("mp_revoke_customer_session", { p_token_hash: tokenHash });
          return ok({ revoked: true });
        }
        const body = await readBody(request);
        let name: string;
        let args: Record<string, unknown>;
        if (path === "/auth/refresh") {
          if (typeof body?.refreshToken !== "string" || !refreshToken.test(body.refreshToken)) {
            return error(401, "SESSION_EXPIRED", "刷新令牌无效");
          }
          const refreshHash = await hashToken(body.refreshToken);
          if (requestedStore) {
            const scope = await api.row<Session>("mp_customer_sessions", "storefront_id", {
              refresh_hash: `eq.${refreshHash}`, storefront_id: `eq.${requestedStore}`, revoked_at: "is.null",
            });
            if (scope?.storefront_id !== requestedStore) return unauthorized();
          }
          name = "mp_rotate_customer_session";
          args = { p_old_refresh_hash: refreshHash };
        } else {
          const code = typeof body?.code === "string" ? body.code.trim() : "";
          if (!/^[A-Za-z0-9_-]{1,128}$/.test(code)) return error(401, "WX_LOGIN_FAILED", "微信 code 格式无效");
          const exchange = await exchangeIdentity(
            env, fetchImpl, code, body?.nickname, selectedStore,
            () => claimPublicRequest(api, "wechat_code_exchange"),
          );
          if ("response" in exchange) return exchange.response;
          name = "mp_issue_wechat_session";
          args = exchange.args;
        }
        const session = makeToken("mps");
        const nextRefresh = makeToken("mpr");
        const hashes = await Promise.all([hashToken(session), hashToken(nextRefresh)]);
        const rows = await api.rpc<IssuedAccount[]>(name, {
          ...args,
          ...(path === "/auth/refresh"
            ? { p_new_token_hash: hashes[0], p_new_refresh_hash: hashes[1] }
            : { p_token_hash: hashes[0], p_refresh_hash: hashes[1] }),
        });
        if (!Array.isArray(rows) || rows.length > 1) throw new Error("Unexpected session result");
        const row = rows[0];
        if (!row) {
          return path === "/auth/refresh"
            ? error(401, "SESSION_EXPIRED", "刷新令牌无效")
            : error(403, "FORBIDDEN", "店铺或消费者账号不可用");
        }
        const previewAuth = Boolean(row.preview_subject);
        return ok({
          session, refreshToken: nextRefresh, expiresAt: row.expires_at, previewAuth,
          account: publicAccount(row.account_id, row.nickname, previewAuth),
        });
      }
      const api = dataApi(env, fetchImpl);
      const activeStore = (id: string) => api.row<Scope>("mp_storefronts", "id,studio_id,owner_id", {
        id: `eq.${id}`, status: "eq.active",
      });

      if (consumerRead) {
        const session = await api.row<Session>(
          "mp_customer_sessions", "account_id,storefront_id,studio_id,owner_id,expires_at",
          { token_hash: `eq.${await hashToken(token!)}`, revoked_at: "is.null" },
        );
        if (!session) return unauthorized();
        const expiry = Date.parse(session.expires_at);
        if (!Number.isFinite(expiry) || expiry <= now()) {
          return error(401, "SESSION_EXPIRED", "登录已过期，请重新登录");
        }
        if (!storefrontId.test(session.storefront_id) ||
            (selectedStore && session.storefront_id !== selectedStore)) return unauthorized();
        const store = await activeStore(session.storefront_id);
        if (!store || store.studio_id !== session.studio_id || store.owner_id !== session.owner_id) {
          return unauthorized();
        }
        const account = await api.row<Account>("mp_customer_accounts", "id,nickname,preview_subject", {
          id: `eq.${session.account_id}`, storefront_id: `eq.${store.id}`,
          studio_id: `eq.${store.studio_id}`, owner_id: `eq.${store.owner_id}`, disabled_at: "is.null",
        });
        if (!account) return unauthorized();
        if (commerce) {
          return await handleCommerce(request, path, api, {
            accountId: account.id, storefrontId: store.id, studioId: store.studio_id, ownerId: store.owner_id,
          }, readBody, hashToken);
        }
        return ok({ account: publicAccount(account.id, account.nickname, Boolean(account.preview_subject)) });
      }

      const verifiedUser = await api.verifyMerchant(token!);
      if (!verifiedUser) return unauthorized();
      if (traceLotId) return await manageTracePublication(request, traceLotId, api, verifiedUser, env("MP_WECHAT_STOREFRONT_ID")?.trim(), readBody, hashToken);
      if (merchantCatalog) return await handleMerchantCatalog(request, path, api, verifiedUser, env("MP_WECHAT_STOREFRONT_ID")?.trim(), readBody);
      if (merchantOrders) return await handleMerchantOrders(request, path, api, verifiedUser, readBody, hashToken);
      const store = await activeStore(merchantAccess![1]);
      if (!store) return forbidden();
      const member = await api.row<{ role: string }>("studio_members", "role", {
        studio_id: `eq.${store.studio_id}`, user_id: `eq.${verifiedUser}`, status: "eq.active",
      });
      if (!member || !["owner", "manager", "roaster"].includes(member.role)) return forbidden();
      return ok({ role: member.role });
    } catch {
      return error(503, "CLOUD_STORAGE_REQUIRED", "云端身份服务暂不可用，请稍后重试");
    }
  };
}

const deno = (globalThis as typeof globalThis & {
  Deno?: { env: { get: Env }; serve: (handler: (request: Request) => Promise<Response>) => void };
}).Deno;
if (deno) deno.serve(createGateway((name) => deno.env.get(name)));

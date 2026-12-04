type Env = (name: string) => string | undefined;

type Scope = { id: string; studio_id: string; owner_id: string };
type Session = Omit<Scope, "id"> & {
  account_id: string;
  storefront_id: string;
  expires_at: string;
};
type Account = { id: string; nickname: string | null; preview_subject: string | null };

const consumerToken = /^mps_[A-Za-z0-9_-]{32}$/;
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

function dataApi(env: Env, fetchImpl: typeof fetch) {
  const base = new URL(env("SUPABASE_URL") ?? "");
  if (base.protocol !== "https:" || base.username || base.password) throw new Error("Invalid project URL");
  const secret = configuredKey(env, "SUPABASE_SECRET_KEYS", "sb_secret_");

  async function request(path: string, init: RequestInit) {
    return fetchImpl(new URL(path, base), {
      ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000),
    });
  }

  async function row<T>(table: string, select: string, filters: Record<string, string>): Promise<T | null> {
    const query = new URLSearchParams({ select, ...filters, limit: "2" });
    const response = await request(`/rest/v1/${table}?${query}`, { headers: { apikey: secret } });
    if (!response.ok) throw new Error("Gateway data lookup failed");
    const rows = await response.json() as T[];
    if (!Array.isArray(rows) || rows.length > 1) throw new Error("Unexpected gateway row count");
    return rows[0] ?? null;
  }

  return {
    row,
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

export function createGateway(env: Env, fetchImpl: typeof fetch = fetch, now: () => number = Date.now) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/(?:functions\/v1\/)?mp-gateway(?=\/|$)/, "");
    const merchantAccess = /^\/merchant\/storefronts\/([A-Za-z0-9_-]{1,96})\/access$/.exec(path);
    if (request.method !== "GET" || (path !== "/me" && !merchantAccess)) {
      return error(404, "NOT_FOUND", "此云端功能尚不可用");
    }

    const token = /^Bearer ([^ ]+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1];
    if (!token || token.length > 4096 || !(path === "/me" ? consumerToken : jwtToken).test(token)) {
      return unauthorized();
    }

    try {
      const api = dataApi(env, fetchImpl);
      const activeStore = (id: string) => api.row<Scope>("mp_storefronts", "id,studio_id,owner_id", {
        id: `eq.${id}`, status: "eq.active",
      });

      if (path === "/me") {
        const session = await api.row<Session>(
          "mp_customer_sessions", "account_id,storefront_id,studio_id,owner_id,expires_at",
          { token_hash: `eq.${await hashToken(token)}`, revoked_at: "is.null" },
        );
        if (!session) return unauthorized();
        const expiry = Date.parse(session.expires_at);
        if (!Number.isFinite(expiry) || expiry <= now()) {
          return error(401, "SESSION_EXPIRED", "登录已过期，请重新登录");
        }
        if (!storefrontId.test(session.storefront_id)) return unauthorized();
        const store = await activeStore(session.storefront_id);
        if (!store || store.studio_id !== session.studio_id || store.owner_id !== session.owner_id) {
          return unauthorized();
        }
        const account = await api.row<Account>("mp_customer_accounts", "id,nickname,preview_subject", {
          id: `eq.${session.account_id}`, storefront_id: `eq.${store.id}`,
          studio_id: `eq.${store.studio_id}`, owner_id: `eq.${store.owner_id}`, disabled_at: "is.null",
        });
        if (!account) return unauthorized();
        return ok({ account: {
          id: account.id, kind: "consumer", b2bStatus: "none",
          nickname: account.nickname, preview: Boolean(account.preview_subject),
        } });
      }

      const verifiedUser = await api.verifyMerchant(token);
      if (!verifiedUser) return unauthorized();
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

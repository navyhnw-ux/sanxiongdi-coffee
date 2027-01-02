import assert from "node:assert/strict";
import { register } from "node:module";
import { beforeEach, it } from "node:test";

type Request = { url: string; header: Record<string, string>; data: unknown };
const storage = new Map<string, string>();
const calls: Request[] = [];
const ok = (value: unknown) => ({ statusCode: 200, data: { ok: true, value } });
const unauthorized = { statusCode: 401, data: { ok: false } };
let reply: (input: Request) => unknown;
let logins = 0;
const taro = {
  getStorageSync: (key: string) => storage.get(key),
  setStorageSync: (key: string, value: string) => storage.set(key, value),
  removeStorageSync: (key: string) => storage.delete(key),
  login: async () => ({ code: "wx-code-" + ++logins }),
  request: async (input: Request) => {
    calls.push(input);
    return reply(input);
  },
};

// Mock only Taro's transport and local storage, exercising the actual service modules.
Object.assign(globalThis, { TARO_APP_API_BASE: "https://qa.invalid", testTaro: taro });
register("data:text/javascript," + encodeURIComponent(`
  export async function resolve(name, context, next) {
    if (name === "@tarojs/taro") return {
      url: "data:text/javascript,export default globalThis.testTaro", shortCircuit: true
    };
    return next(name, context);
  }
`), import.meta.url);
const { api } = await import("../services/api.ts");
const { saveSession, loadSession, clearSession } = await import("../services/session.ts");
const { loginWithWxCode } = await import("../services/wx-login.ts");
const { selectStorefrontEntrance } = await import("../services/storefront.ts");
function enter(storefront: string) { selectStorefrontEntrance("/pages/home/index", { storefront }); }
function session(id = "consumer", token = "first", stale = false) {
  return {
    session: "mps_" + token, refreshToken: "mpr_" + token,
    account: { id, kind: "consumer" as const, nickname: null, preview: false },
    expiresAt: new Date(Date.now() + (stale ? -30000 : 60000)).toISOString(),
  };
}
beforeEach(() => {
  calls.length = 0;
  logins = 0;
  storage.clear();
  enter("north");
  reply = () => unauthorized;
});

it("同店并发微信登录只换取一次凭证，失败可重新登录", async () => {
  await assert.rejects(loginWithWxCode());
  const issued = session();
  reply = () => ok(issued);
  await Promise.all([loginWithWxCode(), loginWithWxCode()]);
  assert.equal(logins, 2);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].data, { code: "wx-code-2" });
  assert.equal(calls[1].header.authorization, undefined);
  assert.deepEqual(loadSession(), issued);
});

it("切店、预览身份和员工身份不能写入微信消费会话", async () => {
  reply = () => { enter("south"); return ok(session()); };
  await assert.rejects(loginWithWxCode(), { code: "STOREFRONT_CHANGED" });
  assert.equal(loadSession("north"), null);
  for (const change of [{ preview: true }, { kind: "staff" }]) {
    reply = () => ok({ ...session(), account: { ...session().account, ...change } });
    await assert.rejects(loginWithWxCode());
    assert.equal(loadSession(), null);
  }
});

it("过期会话并发恢复只请求一次刷新，直接用新令牌提交", async () => {
  saveSession(session("consumer", "expired", true));
  reply = ({ url }) => url.includes("/auth/refresh") ? ok(session("consumer", "next")) : ok("done");
  await Promise.all([api("/me"), api("/orders")]);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].header.authorization, undefined);
  assert.deepEqual(calls.slice(1).map(r => r.header.authorization), ["Bearer mps_next", "Bearer mps_next"]);
});

it("服务端提前撤销时使用原幂等键重试一次，二次拒绝后清理会话", async () => {
  saveSession(session());
  reply = ({ url }) => url.includes("/auth/refresh") ? ok(session("consumer", "next")) : unauthorized;
  await assert.rejects(api("/orders", { method: "POST", idempotencyKey: "attempt1" }), { code: "SESSION_EXPIRED" });
  assert.equal(calls.length, 3);
  assert.equal(calls[0].header["Idempotency-Key"], "attempt1");
  assert.equal(calls[2].header["Idempotency-Key"], "attempt1");
  assert.equal(loadSession(), null);
});

it("刷新超时保留会话，不重放下单；拒绝异常账户并尊重服务端过期", async () => {
  const expired = session("consumer", "expired", true);
  saveSession(expired);
  reply = () => { throw { errMsg: "request:fail timeout" }; };
  await assert.rejects(api("/orders"), { code: "TIMEOUT" });
  assert.equal(calls.length, 1);
  assert.deepEqual(loadSession(), expired);
  reply = () => ok(session("unrelated"));
  await assert.rejects(api("/orders"), { code: "SERVICE_UNAVAILABLE" });
  assert.deepEqual(loadSession(), expired);
  reply = () => unauthorized;
  await assert.rejects(api("/orders"), { code: "SESSION_EXPIRED" });
  assert.equal(loadSession(), null);
});

it("退出或切换账号后丢弃旧响应，旧刷新不能覆盖新身份", async () => {
  saveSession(session());
  reply = () => { clearSession(); return ok("private"); };
  await assert.rejects(api("/me"), { code: "SESSION_EXPIRED" });
  saveSession(session("consumer", "expired", true));
  const replacement = session("another", "new");
  reply = () => { saveSession(replacement); return unauthorized; };
  await assert.rejects(api("/me"), { code: "SESSION_EXPIRED" });
  assert.deepEqual(loadSession(), replacement);
});

it("待确认订单能从空袋找回，切换店铺或账号均不显示", async () => {
  const { checkoutScope } = await import("../services/checkout-scope.ts");
  const { protectCheckout, readCheckout } = await import("./checkout-attempt.ts");
  saveSession(session("alice"));
  const scope = checkoutScope()!;
  assert.equal(scope, "mp-checkout-v1:https://qa.invalid:alice:north");
  const attempt = {
    key: "same-order", storageKey: scope,
    data: { addressId: "A", expectedTotalMinor: 9900, buyerNote: "", items: [{ skuId: "sku", quantity: 1 }] }
  };
  protectCheckout(taro, scope, attempt);
  saveSession(session("bob"));
  assert.equal(readCheckout(taro, checkoutScope()!), null);
  enter("south");
  assert.equal(checkoutScope(), null);
  saveSession(session("alice"));
  assert.equal(readCheckout(taro, checkoutScope()!), null);
  enter("north");
  saveSession(session("alice", "rotated"));
  assert.deepEqual(readCheckout(taro, checkoutScope()!), attempt);
});

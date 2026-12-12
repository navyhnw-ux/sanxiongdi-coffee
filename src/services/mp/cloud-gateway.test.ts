import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createGateway } from "../../../supabase/functions/mp-gateway/index";

const origin = "https://gateway.example.test/functions/v1/mp-gateway";
const mps = `mps_${"a".repeat(32)}`;
const jwt = "header.payload.signature";
const merchantId = "11111111-1111-4111-8111-111111111111";
const storefront = { id: "store-1", studio_id: "studio-a", owner_id: "owner-a" };
const session = {
  account_id: "customer-a", storefront_id: storefront.id, studio_id: storefront.studio_id,
  owner_id: storefront.owner_id, expires_at: "2027-01-01T00:00:00Z",
};

function setup(replies: Record<string, unknown> = {}, settings: Record<string, string> = {}) {
  const env: Record<string, string> = {
    SUPABASE_URL: "https://staging.example.test",
    SUPABASE_SECRET_KEYS: '{"default":"sb_secret_fixture"}',
    SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_fixture"}',
    ...settings,
  };
  const fetcher = vi.fn<(input: URL, init?: RequestInit) => Promise<Response>>(async (input) => {
    const reply = replies[input.pathname];
    if (reply instanceof Response) return reply;
    return Response.json(reply ?? (input.pathname.endsWith("/mp_claim_public_rate_slot")
      ? { allowed: true, retryAfter: 60 }
      : []));
  });
  const handle = createGateway((key) => env[key], fetcher as typeof fetch, () => Date.parse("2026-12-04"));
  function request(path: string, token: string, method = "GET", body?: unknown, idempotencyKey = "checkout_fixture", extraHeaders: Record<string, string> = {}) {
    return handle(new Request(origin + path, {
      method, headers: { Authorization: `Bearer ${token}`, "Idempotency-Key": idempotencyKey, ...extraHeaders },
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
  }
  return { fetcher, request };
}

describe("Staging mini-program gateway authentication", () => {
  it("uses a token hash and database scope, exposing only the consumer DTO", async () => {
    const { fetcher, request } = setup({
      "/rest/v1/mp_customer_sessions": [session],
      "/rest/v1/mp_storefronts": [storefront],
      "/rest/v1/mp_customer_accounts": [{ id: "customer-a", nickname: "测试", preview_subject: null, phone: "private" }],
    });
    const response = await request("/me?studioId=wrong&ownerId=wrong", mps);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      ok: true, value: { account: { id: "customer-a", nickname: "测试", kind: "consumer", b2bStatus: "none", preview: false } },
    });
    const [sessionQuery, storeQuery, accountQuery] = fetcher.mock.calls.map(([url]) => url.searchParams);
    expect(sessionQuery.get("token_hash")).toBe(`eq.${createHash("sha256").update(mps).digest("hex")}`);
    expect(sessionQuery.get("revoked_at")).toBe("is.null");
    expect(storeQuery.get("status")).toBe("eq.active");
    expect(accountQuery.get("studio_id")).toBe("eq.studio-a");
    expect(accountQuery.get("owner_id")).toBe("eq.owner-a");
    expect(accountQuery.get("disabled_at")).toBe("is.null");
    expect(accountQuery.get("id")).toBe("eq.customer-a");
  });

  it("rejects unknown, expired, mismatched and disabled sessions", async () => {
    for (const [sessions, stores, code] of [
      [[], [], "UNAUTHENTICATED"],
      [[{ ...session, expires_at: "2000-01-01" }], [], "SESSION_EXPIRED"],
      [[session], [{ ...storefront, owner_id: "different" }], "UNAUTHENTICATED"],
      [[session], [storefront], "UNAUTHENTICATED"],
    ]) {
      const { request } = setup({
        "/rest/v1/mp_customer_sessions": sessions,
        "/rest/v1/mp_storefronts": stores,
        "/rest/v1/mp_customer_accounts": [],
      });
      const response = await request("/me", mps);
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ error: { code } });
    }
  });

  it("re-verifies merchant JWTs and restricts roles to the resolved storefront workspace", async () => {
    for (const [membership, status] of [[[{ role: "manager" }], 200], [[{ role: "viewer" }], 403], [[], 403]] as const) {
      const { fetcher, request } = setup({
        "/auth/v1/user": { id: merchantId },
        "/rest/v1/mp_storefronts": [storefront],
        "/rest/v1/studio_members": membership,
      });
      expect((await request("/merchant/storefronts/store-1/access?studioId=wrong", jwt)).status).toBe(status);
      expect(fetcher.mock.calls[0][1]?.headers).toEqual({
        apikey: "sb_publishable_fixture", Authorization: `Bearer ${jwt}`,
      });
      const membershipQuery = fetcher.mock.calls[2][0].searchParams;
      expect(membershipQuery.get("user_id")).toBe(`eq.${merchantId}`);
      expect(membershipQuery.get("studio_id")).toBe("eq.studio-a");
      expect(membershipQuery.get("status")).toBe("eq.active");
    }
  });

  it("rejects wrong credential kinds and leaves unsupported writes closed", async () => {
    const { fetcher, request } = setup();
    expect((await request("/me", jwt)).status).toBe(401);
    expect((await request("/merchant/storefronts/store-1/access", mps)).status).toBe(401);
    expect((await request("/merchant/storefronts/store-1/access", jwt, "POST")).status).toBe(404);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("keeps upstream errors and secret material out of the client response", async () => {
    const { request } = setup({
      "/rest/v1/mp_customer_sessions": new Response("debug secret or query here", { status: 500 }),
    });
    const response = await request("/me", mps);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("debug secret");
  });
});

describe("consumer session lifecycle", () => {
  const issued = [{ account_id: "customer-a", nickname: null, preview_subject: null, expires_at: session.expires_at }];
  const oldRefresh = `mpr_${"a".repeat(32)}`;
  const hash = (input: string) => createHash("sha256").update(input).digest("hex");

  it("fails closed when WeChat is unconfigured", async () => {
    const { request, fetcher } = setup();
    const result = await request("/auth/wx-login", "", "POST", { code: "wx-test-code" });
    expect(result.status).toBe(503);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("exchanges a WeChat code and persists only the session hashes and verified identity", async () => {
    const { request, fetcher } = setup({
      "/sns/jscode2session": { openid: "wx_verified", session_key: "never-store-this" },
      "/rest/v1/rpc/mp_issue_wechat_session": issued,
    }, {
      WECHAT_APPID: "wx_test", WECHAT_APPSECRET: "secret_fixture", MP_WECHAT_STOREFRONT_ID: "store-1",
    });
    const response = await request("/auth/wx-login", "", "POST", { code: "wx-test-code", storefrontId: "untrusted" });
    expect(response.status).toBe(200);
    const { value } = await response.json();
    expect(value.session).toMatch(/^mps_[A-Za-z0-9_-]{32}$/);
    expect(value.refreshToken).toMatch(/^mpr_[A-Za-z0-9_-]{32}$/);
    expect(JSON.parse(String(fetcher.mock.calls[2][1]?.body))).toEqual({
      p_storefront_id: "store-1", p_app_id: "wx_test", p_openid: "wx_verified",
      p_unionid: null, p_nickname: null,
      p_token_hash: hash(value.session), p_refresh_hash: hash(value.refreshToken),
    });
    expect(JSON.stringify(value)).not.toContain("never-store-this");
  });

  it("rotates both tokens together and rejects a consumed refresh token", async () => {
    const path = "/rest/v1/rpc/mp_rotate_customer_session";
    const replies: Record<string, unknown> = { [path]: issued };
    const { request, fetcher } = setup(replies);
    const response = await request("/auth/refresh", "", "POST", { refreshToken: oldRefresh });
    const { value } = await response.json();
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
      p_old_refresh_hash: hash(oldRefresh),
      p_new_token_hash: hash(value.session), p_new_refresh_hash: hash(value.refreshToken),
    });
    replies[path] = [];
    expect((await request("/auth/refresh", "", "POST", { refreshToken: oldRefresh })).status).toBe(401);
  });

  it("revokes using the access hash and rejects an oversized JSON body", async () => {
    const { request, fetcher } = setup({ "/rest/v1/rpc/mp_revoke_customer_session": true });
    const response = await request("/auth/logout", mps, "POST");
    expect(response.status).toBe(200);
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({ p_token_hash: hash(mps) });
    expect((await request("/auth/refresh", "", "POST", { refreshToken: "x".repeat(2048) })).status).toBe(401);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("scoped cloud checkout", () => {
  const scope = {
    "/rest/v1/mp_customer_sessions": [session],
    "/rest/v1/mp_storefronts": [storefront],
    "/rest/v1/mp_customer_accounts": [{ id: "customer-a", nickname: null, preview_subject: null }],
  };
  it("quotes DB prices and aggregates aliases sharing a finished SKU", async () => {
    const row = { product_id: "product", product_name: "Coffee", sku_name: "227g", price_minor: 4580, stock_key: "private-sku", available_bags: 1 };
    const { request } = setup({
      ...scope,
      "/rest/v1/rpc/mp_read_retail_quote": [{ ...row, sku_id: "a" }, { ...row, sku_id: "b" }],
    });
    const response = await request("/orders/preview", mps, "POST", {
      items: [{ skuId: "a", quantity: 1, priceMinor: 1 }, { skuId: "b", quantity: 1 }],
    });
    const body = await response.json();
    expect(body.value).toMatchObject({ sellable: false, totalMinor: 9160, issues: [{ skuId: "a" }, { skuId: "b" }] });
    expect(JSON.stringify(body)).not.toContain("private-sku");
  });

  it("ignores spoofed order scope and all client line prices", async () => {
    const { request, fetcher } = setup({
      ...scope,
      "/rest/v1/rpc/mp_create_retail_order": { orderId: "ord_fixture", idempotent: false },
      "/rest/v1/mp_orders": [{
        id: "ord_fixture", code: "MPFixture", status: "awaiting_confirmation",
        shipping_address_snapshot: { name: "Test", internal: "private" },
        mp_order_items: [], subtotal_minor: 4580, shipping_fee_minor: 0, total_minor: 4580,
      }],
    });
    const response = await request("/orders", mps, "POST", {
      studioId: "wrong", accountId: "wrong", items: [{ skuId: "a", quantity: 1, unitPriceMinor: 1 }],
      addressId: "addr_fixture", expectedTotalMinor: 4580,
    });
    expect(response.status).toBe(201);
    expect(JSON.stringify(await response.json())).not.toContain("private");
    const requestBody = JSON.parse(String(fetcher.mock.calls[3][1]?.body));
    expect(requestBody.p_payload).toMatchObject({
      studioId: "studio-a", storefrontId: "store-1", accountId: "customer-a",
      lines: [{ mpSkuId: "a", quantity: 1 }],
    });
    expect(requestBody.p_payload.lines[0]).not.toHaveProperty("unitPriceMinor");
  });

  it("returns the same 404 for another customer's order and hides database constraints", async () => {
    const { request, fetcher } = setup({
      ...scope,
      "/rest/v1/mp_orders": [],
      "/rest/v1/rpc/mp_create_retail_order": Response.json({ message: "internal constraint" }, { status: 400 }),
    });
    expect((await request("/orders/other", mps)).status).toBe(404);
    expect(fetcher.mock.calls[3][0].searchParams.get("customer_account_id")).toBe("eq.customer-a");
    const response = await request("/orders", mps, "POST", {
      items: [{ skuId: "a", quantity: 1 }], addressId: "addr_a", expectedTotalMinor: 4580,
    });
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("internal constraint");
  });
});

describe("configured storefront catalogue", () => {
  it("fails closed for QA direct reads and permits only the configured preview key", async () => {
    const configured = "a".repeat(64);
    const settings = { MP_WECHAT_STOREFRONT_ID: "qa-checkout-fixture" };
    const paths = ["/catalog/products", "/catalog/products/coffee", "/trace/" + "a".repeat(22)];
    const unconfigured = setup({}, settings);
    for (const path of paths) expect((await unconfigured.request(path, "")).status).toBe(503);
    expect(unconfigured.fetcher).not.toHaveBeenCalled();

    const guarded = setup({
      "/rest/v1/rpc/mp_read_public_trace": { productName: "Coffee", lotCode: "QA", events: [] },
    }, { ...settings, MP_QA_PUBLIC_READ_KEY: configured });
    for (const path of paths) {
      expect((await guarded.request(path, "")).status).toBe(403);
      expect((await guarded.request(path, "", "GET", undefined, undefined, {
        "x-mp-qa-read-key": "b".repeat(64),
      })).status).toBe(403);
    }
    expect(guarded.fetcher).not.toHaveBeenCalled();
    const headers = { "x-mp-qa-read-key": configured };
    expect((await guarded.request(paths[0], "", "GET", undefined, undefined, headers)).status).toBe(200);
    expect((await guarded.request(paths[2], "", "GET", undefined, undefined, headers)).status).toBe(200);
  });


  it("returns only public fields and availability from the configured shop", async () => {
    const { request, fetcher } = setup({
      "/rest/v1/rpc/mp_read_public_catalog": [{
        product_id: "coffee", product_name: "Coffee", sku_id: "coffee227", sku_name: "227g",
        net_weight_grams: 227, unit_label: "袋", price_minor: 4580, bake_level: "中烘",
        in_stock: true, internal_id: "private",
      }],
    }, { MP_WECHAT_STOREFRONT_ID: "configured-store" });
    const response = await request("/catalog/products/coffee?store=wrong", "");
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.value.product).toMatchObject({ productId: "coffee", availability: "in_stock", priceKind: "official" });
    expect(body.value.product.skus).toMatchObject([{ skuId: "coffee227", availability: "in_stock", priceText: "¥45.80" }]);
    expect(JSON.stringify(body)).not.toContain("private");
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({ p_storefront_id: "configured-store" });
  });

  it("does not fall back to a different or static shop", async () => {
    const { request, fetcher } = setup();
    expect((await request("/catalog/products?store=wrong", "")).status).toBe(503);
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("merchant fulfillment endpoints", () => {
  const workspace = "22222222-2222-4222-8222-222222222222";
  const query = `?workspace=${workspace}`;
  it("uses the verified identity and workspace, not merchant client-supplied scope", async () => {
    const { request, fetcher } = setup({
      "/auth/v1/user": { id: merchantId },
      "/rest/v1/studio_members": [{ role: "manager" }],
      "/rest/v1/rpc/mp_ship_merchant_order": { shipmentId: "ship_1", idempotent: true },
    });
    const response = await request("/merchant/orders/order-1/ship" + query, jwt, "POST", {
      studioId: "forged", actorId: "forged", carrierName: "顺丰", trackingNumber: "QA1",
    });
    expect(response.status).toBe(200);
    const encoded = JSON.parse(String(fetcher.mock.calls[2][1]?.body));
    expect(encoded).toMatchObject({
      p_actor_id: merchantId, p_payload: { studioId: workspace, orderId: "order-1", carrierName: "顺丰" },
    });
    expect(JSON.stringify(encoded)).not.toContain("forged");
  });

  it("permits viewers to read but rejects writes and unauthenticated consumers", async () => {
    const { request, fetcher } = setup({
      "/auth/v1/user": { id: merchantId },
      "/rest/v1/studio_members": [{ role: "viewer" }],
      "/rest/v1/mp_orders": [{ id: "ord", status: "confirmed", total_minor: 4580 }],
    });
    const listed = await request("/merchant/orders" + query, jwt);
    expect(await listed.json()).toMatchObject({ value: { items: [{ canAdvance: false, canShip: false }] } });
    expect((await request("/merchant/orders/ord/ship" + query, jwt, "POST")).status).toBe(403);
    expect((await request("/merchant/orders" + query, mps)).status).toBe(401);
    expect(fetcher.mock.calls.some(([url]) => url.pathname.includes("/rpc/"))).toBe(false);
  });
});

describe("merchant catalogue authorization", () => {
  const workspace = "22222222-2222-4222-8222-222222222222";
  const path = `/merchant/catalog/mappings?workspace=${workspace}`;
  it("pins mapping writes to the configured storefront and verified Workspace membership", async () => {
    const { request, fetcher } = setup({
      "/auth/v1/user": { id: merchantId },
      "/rest/v1/studio_members": [{ role: "manager" }],
      "/rest/v1/mp_storefronts": [{ id: "configured-shop" }],
      "/rest/v1/rpc/mp_bind_merchant_catalog_sku": "map",
    }, { MP_WECHAT_STOREFRONT_ID: "configured-shop" });
    const response = await request(path, jwt, "POST", {
      mpSkuId: "public-sku", productId: "internal-product", skuId: "internal-sku", storefrontId: "untrusted",
    });
    expect(response.status).toBe(200);
    expect(JSON.parse(String(fetcher.mock.calls[3][1]?.body))).toMatchObject({
      p_storefront_id: "configured-shop", p_studio_id: workspace, p_actor_id: merchantId,
    });
  });

  it("keeps a different Workspace from writing to the configured shop", async () => {
    const { request, fetcher } = setup({
      "/auth/v1/user": { id: merchantId },
      "/rest/v1/studio_members": [{ role: "manager" }],
      "/rest/v1/mp_storefronts": [],
    }, { MP_WECHAT_STOREFRONT_ID: "configured-shop" });
    expect((await request(path, jwt, "POST", {})).status).toBe(403);
    expect(fetcher.mock.calls.some(([url]) => url.pathname.includes("/rpc/"))).toBe(false);
  });
});

describe("explicit QR storefront", () => {
  const allowed = { MP_WECHAT_STOREFRONT_ID: storefront.id, MP_PUBLIC_STOREFRONT_IDS: "partner-store,qa-hidden" };

  it("forwards only the allowed storefront on public catalogue, trace, and verified WeChat login", async () => {
    const { request, fetcher } = setup({
      "/rest/v1/rpc/mp_read_public_trace": { productName: "Coffee", lotCode: "PACK-PARTNER", events: [] },
      "/sns/jscode2session": { openid: "wx_verified" },
      "/rest/v1/rpc/mp_issue_wechat_session": [{ account_id: "partner-customer", expires_at: session.expires_at }],
    }, { ...allowed, WECHAT_APPID: "wx_test", WECHAT_APPSECRET: "secret_fixture" });
    for (const path of [
      "/catalog/products?storefront=unknown",
      "/catalog/products?storefront=qa-hidden",
      "/catalog/products?storefront=partner-store&storefront=store-1",
    ]) expect((await request(path, "")).status).toBe(404);
    expect(fetcher).not.toHaveBeenCalled();
    expect((await request("/catalog/products?storefront=partner-store", "")).status).toBe(200);
    expect((await request(`/trace/${"a".repeat(22)}?storefront=partner-store`, "")).status).toBe(200);
    expect((await request("/auth/wx-login?storefront=partner-store", "", "POST", { code: "fixture" })).status).toBe(200);
    const scopedCalls = fetcher.mock.calls.filter(([url]) => /\/(mp_read_public_catalog|mp_read_public_trace|mp_issue_wechat_session)$/.test(url.pathname));
    expect(scopedCalls).toHaveLength(3);
    for (const [, init] of scopedCalls) expect(JSON.parse(String(init?.body)).p_storefront_id).toBe("partner-store");
  });

  it("denies commerce and refresh with credentials from another storefront", async () => {
    const { request, fetcher } = setup({
      "/rest/v1/mp_customer_sessions": [session],
    }, allowed);
    const response = await request("/orders?storefront=partner-store", mps);
    expect(response.status).toBe(401);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const refresh = await request("/auth/refresh?storefront=partner-store", "", "POST", {
      refreshToken: `mpr_${"b".repeat(32)}`,
    });
    expect(fetcher.mock.calls[1][0].searchParams.get("storefront_id")).toBe("eq.partner-store");
    // PostgREST enforces this filter. The mock's unfiltered row must also fail closed.
    expect(refresh.status).toBe(401);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("public lot trace", () => {
  const trace = "a".repeat(22);
  it("binds the anonymous trace hash to the deployment storefront", async () => {
    const { request, fetcher } = setup({
      "/rest/v1/rpc/mp_read_public_trace": { productName: "Coffee", lotCode: "PACK-QA", events: [] },
    }, { MP_WECHAT_STOREFRONT_ID: "store-1" });
    const response = await request("/trace/" + trace, "");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({
      p_code_hash: createHash("sha256").update(trace).digest("hex"), p_storefront_id: "store-1",
    });
  });

  it("reports missing and invalid codes without an internal lookup for invalid tokens", async () => {
    const { request, fetcher } = setup({ "/rest/v1/rpc/mp_read_public_trace": Response.json(null) }, { MP_WECHAT_STOREFRONT_ID: "store-1" });
    expect((await request("/trace/" + trace, "")).status).toBe(404);
    expect((await request("/trace/internal-id", "")).status).toBe(404);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("merchant trace publication routes", () => {
  const path = "/merchant/trace/lot-1?workspace=22222222-2222-4222-8222-222222222222";
  const identity = { "/auth/v1/user": { id: merchantId } };

  it("publishes after explicit review and passes only a random code hash and verified scope", async () => {
    const { request, fetcher } = setup({
      ...identity,
      "/rest/v1/studio_members": [{ role: "manager" }],
      "/rest/v1/rpc/mp_publish_batch_trace": "2026-12-04T01:00:00Z",
      "/rest/v1/rpc/mp_read_public_trace": { lotCode: "PACK-QA", productName: "Public Coffee", internalCost: 4 },
    }, { MP_WECHAT_STOREFRONT_ID: "configured-store" });
    const response = await request(path, jwt, "POST", { reviewed: true, events: "untrusted" });
    expect(response.status).toBe(200);
    const { value } = await response.json();
    const code = value.code;
    expect(value).toMatchObject({ lotCode: "PACK-QA", productName: "Public Coffee" });
    expect(value).not.toHaveProperty("internalCost");
    expect(code).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const body = JSON.parse(String(fetcher.mock.calls[2][1]?.body));
    expect(body).toMatchObject({
      p_actor_id: merchantId, p_storefront_id: "configured-store", p_lot_id: "lot-1",
      p_code_hash: createHash("sha256").update(code).digest("hex"),
    });
    expect(JSON.stringify(body)).not.toContain("untrusted");
    expect(JSON.stringify(body)).not.toContain(code);
  });

  it("rejects a roaster or a missing review before invoking any write", async () => {
    for (const [role, status] of [["roaster", 403], ["manager", 400]] as const) {
      const { request, fetcher } = setup({
        ...identity, "/rest/v1/studio_members": [{ role }],
      }, { MP_WECHAT_STOREFRONT_ID: "configured-store" });
      expect((await request(path, jwt, "POST", {})).status).toBe(status);
      expect(fetcher.mock.calls.some(([url]) => url.pathname.includes("/rpc/"))).toBe(false);
    }
  });
});

describe("merchant trace status and revocation", () => {
  it("returns only publication status and revokes within the verified workspace", async () => {
    const workspace = "22222222-2222-4222-8222-222222222222";
    const path = `/merchant/trace/lot-1?workspace=${workspace}`;
    const publishedAt = "2026-12-04T09:00:00Z";
    const { request, fetcher } = setup({
      "/auth/v1/user": { id: merchantId },
      "/rest/v1/studio_members": [{ role: "manager" }],
      "/rest/v1/mp_trace_publications": [{ published_at: publishedAt, code_hash: "private" }],
    }, { MP_WECHAT_STOREFRONT_ID: "configured-shop" });
    const response = await request(path, jwt);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: true, value: { publishedAt } });
    const lookup = fetcher.mock.calls.find(([url]) => url.pathname.endsWith("/mp_trace_publications"));
    expect(Object.fromEntries(lookup?.[0].searchParams ?? [])).toMatchObject({
      select: "published_at",
      storefront_id: "eq.configured-shop",
      studio_id: `eq.${workspace}`,
      finished_lot_id: "eq.lot-1",
      revoked_at: "is.null",
    });

    expect(await (await request(path, jwt, "DELETE")).json()).toEqual({
      ok: true, value: { revoked: true },
    });
    const revoke = fetcher.mock.calls.find(([url]) => url.pathname.endsWith("/mp_revoke_batch_trace"));
    expect(JSON.parse(String(revoke?.[1]?.body))).toEqual({
      p_actor_id: merchantId,
      p_studio_id: workspace,
      p_storefront_id: "configured-shop",
      p_lot_id: "lot-1",
    });
  });
});

describe("shared limits for expensive public operations", () => {
  const rate = "/rest/v1/rpc/mp_claim_public_rate_slot";

  it("returns Retry-After without looking up the code after the trace budget is exhausted", async () => {
    const { request, fetcher } = setup({ [rate]: { allowed: false, retryAfter: 12 } }, { MP_WECHAT_STOREFRONT_ID: "store-1" });
    const response = await request("/trace/" + "a".repeat(22), "");
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("12");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({ p_action: "trace_lookup" });
  });

  it("does not call WeChat after the exchange budget is exhausted", async () => {
    const { request, fetcher } = setup({ [rate]: { allowed: false, retryAfter: 23 } }, {
      WECHAT_APPID: "wx_test", WECHAT_APPSECRET: "secret_fixture", MP_WECHAT_STOREFRONT_ID: "store-1",
    });
    const response = await request("/auth/wx-login", "", "POST", { code: "valid-fixture" });
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("23");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({ p_action: "wechat_code_exchange" });
  });

  it("fails closed if the shared limiter is unavailable", async () => {
    const { request, fetcher } = setup({ [rate]: new Response("unavailable", { status: 503 }) }, { MP_WECHAT_STOREFRONT_ID: "store-1" });
    expect((await request("/trace/" + "a".repeat(22), "")).status).toBe(503);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

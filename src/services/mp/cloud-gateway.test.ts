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

function setup(replies: Record<string, unknown> = {}) {
  const env: Record<string, string> = {
    SUPABASE_URL: "https://staging.example.test",
    SUPABASE_SECRET_KEYS: '{"default":"sb_secret_fixture"}',
    SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_fixture"}',
  };
  const fetcher = vi.fn<(input: URL, init?: RequestInit) => Promise<Response>>(async (input) => {
    const reply = replies[input.pathname];
    if (reply instanceof Response) return reply;
    return Response.json(reply ?? []);
  });
  const handle = createGateway((key) => env[key], fetcher as typeof fetch, () => Date.parse("2026-12-04"));
  function request(path: string, token: string, method = "GET") {
    return handle(new Request(origin + path, { method, headers: { Authorization: `Bearer ${token}` } }));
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

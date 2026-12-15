import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), getUser: vi.fn() }));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc }),
}));

const studioId = "2a000000-0000-4000-8000-000000000001";
const endpoint = "https://coffee.test/api/platform/membership";
const user = { id: "operator", email_confirmed_at: "2026-12-12" };
const grant = { action: "grant", studioId, source: "internal", plan: "business" };
function send(body: object, origin = "https://coffee.test") {
  return POST(new Request(endpoint, { method: "POST", headers: { origin }, body: JSON.stringify(body) }));
}

describe("platform membership boundaries", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user } });
    mocks.rpc.mockResolvedValue({ data: { updated: true } });
  });

  it.each([
    [401, null, null],
    [403, { ...user, email_confirmed_at: null }, null],
    [403, user, { code: "user_banned", status: 403 }],
    [401, user, { code: "session_expired", status: 401 }],
    [503, user, { status: 500 }],
  ])("checks verified identity before reads and writes (%i)", async (status, actor, error) => {
    mocks.getUser.mockResolvedValue({ data: { user: actor }, error });
    expect((await GET(new Request(endpoint))).status).toBe(status);
    expect((await send(grant)).status).toBe(status);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("does not forward exceptions or account details on an Auth outage", async () => {
    mocks.getUser.mockRejectedValue(new Error("private details"));
    const response = await send(grant);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private details");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("leaves platform authority with the database and strips unrequested fields", async () => {
    mocks.rpc.mockResolvedValue({ error: { code: "42501", message: "private details" } });
    const response = await send({ ...grant, studioId: studioId.toUpperCase(), actor: "admin", priceMinor: 3500 });
    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain("private details");
    expect(mocks.rpc).toHaveBeenCalledWith("platform_membership_v1", {
      p_action: "grant", p_payload: { studioId, source: "internal", plan: "business", endsAt: null },
    });
  });

  it("rejects cross-origin, expired or incomplete authorizations before RPC", async () => {
    expect((await send(grant, "https://other.test")).status).toBe(403);
    expect((await send({ ...grant, endsAt: "2001-01-01T00:00:00Z" })).status).toBe(400);
    expect((await send({ ...grant, source: "subscription" })).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("preserves omitted reference prices and distinguishes an explicit reset", async () => {
    const plan = { plan: "free", coreWrite: false, counter: false, storefront: false };
    for (const payload of [plan, { ...plan, priceMinor: null }]) {
      const response = await send({ ...payload, action: "setPlan", studioId });
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(mocks.rpc.mock.lastCall?.[1].p_payload).toStrictEqual(payload);
    }
  });
});

it("normalizes subscription expiry, strips grant fields from revocations and validates limits", async () => {
  mocks.getUser.mockResolvedValue({ data: { user } });
  mocks.rpc.mockResolvedValue({ data: { updated: true } });
  const source = "subscription";
  expect((await send({ ...grant, source, endsAt: "2099-01-01T08:00:00+08:00" })).status).toBe(200);
  expect(mocks.rpc.mock.lastCall?.[1].p_payload).toStrictEqual({
    studioId, source, plan: "business", endsAt: "2099-01-01T00:00:00.000Z",
  });
  expect((await send({ ...grant, action: "revoke", source, endsAt: "ignored" })).status).toBe(200);
  expect(mocks.rpc.mock.lastCall?.[1].p_payload).toStrictEqual({ studioId, source });
  for (const [action, key, min, max] of [
    ["setTrialDays", "trialDays", 0, 90], ["setInviteHours", "inviteHours", 1, 168],
  ] as const) {
    for (const value of [min, max]) {
      expect((await send({ action, [key]: value })).status).toBe(200);
    }
    for (const value of [min - 1, max + 1, 1.5, "1"]) {
      expect((await send({ action, [key]: value })).status).toBe(400);
    }
  }
});

import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), list: vi.fn() }));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { email_confirmed_at: "2026-12-12" } } }) },
    rpc: mocks.rpc,
  }),
}));
vi.mock("@/lib/sandbox-billing", () => ({ listSandboxInvoices: mocks.list }));

import { GET } from "./route";
const endpoint = "https://coffee.test/api/platform/billing";

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("BILLING_SANDBOX_ENABLED", "1");
  vi.stubEnv("BILLING_SANDBOX_WEBHOOK_SECRET", "only-a-fixture-for-sandbox-billing");
  vi.stubEnv("BILLING_SANDBOX_LEDGER_PATH", "/tmp/fixture-ledger");
});
afterEach(() => vi.unstubAllEnvs());

it("denies tenant-only account access before reading the sandbox ledger", async () => {
  mocks.rpc.mockResolvedValue({ data: false });
  expect((await GET(new Request(endpoint))).status).toBe(403);
  expect(mocks.rpc).toHaveBeenCalledWith("platform_access_v2");
  expect(mocks.list).not.toHaveBeenCalled();
});

it("returns a non-cacheable disabled status in production even if configured", async () => {
  vi.stubEnv("VERCEL_ENV", "production");
  mocks.rpc.mockResolvedValue({ data: true });
  const result = await GET(new Request(endpoint));
  expect(result.headers.get("cache-control")).toBe("private, no-store");
  expect(await result.json()).toEqual({ ok: true, value: { sandboxEnabled: false, hasMore: false, invoices: [], stripeEvents: null } });
  expect(mocks.list).not.toHaveBeenCalled();
});

it("loads only one page from the server-configured test ledger", async () => {
  mocks.rpc.mockResolvedValue({ data: true });
  mocks.list.mockReturnValue({ hasMore: true, invoices: [{ id: "fixture", amountFen: 500, refundedFen: 100 }] });
  const result = await GET(new Request(endpoint + "?offset=50&path=/other"));
  expect(mocks.list).toHaveBeenCalledWith("/tmp/fixture-ledger", 50);
  expect((await result.json()).value.sandboxEnabled).toBe(true);
});

it("shows Stripe reconciliation events only after platform permission", async () => {
  const event = { id: "evt_fixture", outcome: "review" };
  mocks.rpc.mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: [event] });
  mocks.list.mockReturnValue({ hasMore: false, invoices: [] });
  expect((await (await GET(new Request(endpoint))).json()).value.stripeEvents).toEqual([event]);
  expect(mocks.rpc).toHaveBeenNthCalledWith(2, "platform_stripe_events_v12");
});

import Stripe from "stripe";
import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const { config, client, relay, observe } = vi.hoisted(() => ({
  config: vi.fn(), client: vi.fn(), relay: vi.fn(), observe: vi.fn(),
}));
vi.mock("@/services/billing/stripe-billing", async original => ({
  ...await original<typeof import("@/services/billing/stripe-billing")>(),
  stripeConfig: config, client, stripeRelay: relay,
}));
vi.mock("@/services/billing/stripe-events", async original => ({
  ...await original<typeof import("@/services/billing/stripe-events")>(), observeSubscription: observe,
}));

const stripe = new Stripe("sk_test_sample");
const account = vi.fn();
const secret = "whsec_local_fixture";
function webhook(overrides = {}, tamper = false) {
  const payload = JSON.stringify({ id: "evt_Test", type: "checkout.session.completed",
    data: { object: { subscription: "sub_Test" } }, livemode: false, ...overrides });
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
  return new Request("https://preview.example/api/webhooks/stripe", {
    method: "POST", headers: { "stripe-signature": signature }, body: payload + (tamper ? " " : ""),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  config.mockReturnValue({ webhook: secret, account: "acct_Test", live: false });
  client.mockReturnValue({ webhooks: stripe.webhooks, accounts: { retrieve: account } });
  account.mockResolvedValue({ id: "acct_Test" });
  relay.mockResolvedValue({ outcome: "pending" });
  observe.mockResolvedValue({ studio: "s", buyer: "b", evidence: { status: "pending" } });
});
it("rejects modified bodies, wrong modes and wrong connected accounts before provider access", async () => {
  for (const req of [webhook({}, true), webhook({ livemode: true }), webhook({ account: "acct_Wrong" })]) {
    expect((await POST(req)).status).toBe(400);
  }
  expect(account).not.toHaveBeenCalled();
  expect(relay).not.toHaveBeenCalled();
});
it("requires a known account and a fresh observation, including on signed checkout completion", async () => {
  account.mockResolvedValueOnce({ id: "acct_Other" });
  expect((await POST(webhook())).status).toBe(503);
  expect(observe).not.toHaveBeenCalled();
  expect((await POST(webhook())).status).toBe(204);
  expect(relay).toHaveBeenCalledWith(expect.anything(), "event", "s", "b", { status: "pending" });
});
it("allows delivery retry on durable write failure without returning private errors", async () => {
  relay.mockRejectedValueOnce(Error("sensitive"));
  const failed = await POST(webhook());
  expect(failed.status).toBe(503);
  expect(await failed.text()).toBe("");
  expect((await POST(webhook())).status).toBe(204);
  expect(observe).toHaveBeenCalledTimes(2);
});
it("retries an unbound charge but acknowledges a persisted duplicate", async () => {
  relay.mockResolvedValueOnce({ outcome: "unbound" }).mockResolvedValueOnce({ outcome: "duplicate" });
  expect((await POST(webhook())).status).toBe(503);
  expect((await POST(webhook())).status).toBe(204);
});

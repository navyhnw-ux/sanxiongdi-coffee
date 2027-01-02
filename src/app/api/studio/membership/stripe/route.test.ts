import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { auth, relay, sdk } = vi.hoisted(() => ({ auth: vi.fn(), relay: vi.fn(), sdk: vi.fn() }));
vi.mock("@/lib/studio-auth-v3", () => ({ verifiedActiveStudio: auth }));
vi.mock("@/services/billing/stripe-billing", async importOriginal => ({
  ...await importOriginal<typeof import("@/services/billing/stripe-billing")>(),
  client: sdk, stripeRelay: relay,
}));
import { POST } from "./route";
import { stripeConfig } from "@/services/billing/stripe-billing";

const env = {
  VERCEL_ENV: "preview", STRIPE_BILLING_ENABLED: "1", STRIPE_RETURN_ORIGIN: "https://studio.vercel.app",
  NEXT_PUBLIC_SUPABASE_URL: "https://dcxnzyylpzjnalqdpwpt.supabase.co", STRIPE_PORTAL_CONFIG_ID: "bpc_Fixture",
  STRIPE_SECRET_KEY: "sk_test_fixture", STRIPE_RELAY_KEY: "a".repeat(64), STRIPE_WEBHOOK_SECRET: "whsec_fixture",
  STRIPE_ACCOUNT_ID: "acct_Fixture", STRIPE_PRICE_LITE_MONTHLY: "price_1", STRIPE_PRICE_LITE_YEARLY: "price_2",
  STRIPE_PRICE_PRO_MONTHLY: "price_3", STRIPE_PRICE_PRO_YEARLY: "price_4",
  STRIPE_PRICE_BUSINESS_MONTHLY: "price_5", STRIPE_PRICE_BUSINESS_YEARLY: "price_6",
};
function request(body: object, studio = "studio-a", origin = env.STRIPE_RETURN_ORIGIN) {
  return new Request(env.STRIPE_RETURN_ORIGIN + "/api/studio/membership/stripe", {
    method: "POST", headers: { origin, "x-expected-studio-id": studio }, body: JSON.stringify(body),
  });
}

const checkout = { action: "checkout", plan: "business", period: "yearly", consent: true };
const binding = { customer_id: "cus_Fixture", checkout_id: "attempt", checkout_until: "2030-01-01T00:00:00Z" };
const portal = { id: "bpc_Fixture", active: true, livemode: false, features: {
  subscription_cancel: { enabled: true, mode: "at_period_end" }, subscription_update: { enabled: false },
} };
const price = { id: "price_6", currency: "cny", billing_scheme: "per_unit", unit_amount: 299800, active: true, livemode: false,
  product: { name: "Coffee OS Business", active: true, metadata: {}, livemode: false },
  recurring: { interval: "year", interval_count: 1, usage_type: "licensed" } };
const stripe = {
  accounts: { retrieve: vi.fn() }, prices: { retrieve: vi.fn() },
  billingPortal: { sessions: { create: vi.fn() }, configurations: { retrieve: vi.fn() } },
  customers: { create: vi.fn() }, subscriptions: { list: vi.fn() }, checkout: { sessions: { create: vi.fn() } },
};
beforeEach(() => {
  vi.resetAllMocks();
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  vi.stubEnv("STRIPE_CHECKOUT_PAUSED", "0");
  auth.mockResolvedValue({ ok: true, user: { id: "owner" }, active: { role: "owner", studioId: "studio-a" } });
  sdk.mockReturnValue(stripe);
  stripe.accounts.retrieve.mockResolvedValue({ id: "acct_Fixture", charges_enabled: true, capabilities: { card_payments: "active" } });
  stripe.prices.retrieve.mockResolvedValue(price);
  stripe.billingPortal.configurations.retrieve.mockResolvedValue(portal);
  stripe.subscriptions.list.mockResolvedValue({ data: [], has_more: false });
  stripe.checkout.sessions.create.mockResolvedValue({ status: "open", url: "https://checkout.stripe.com/test" });
  relay.mockResolvedValue(binding);
});
afterEach(() => vi.unstubAllEnvs());

describe("Stripe owner checkout boundary", () => {
  it("keeps six distinct test prices separate from production and disallows incomplete config", () => {
    expect(stripeConfig(env)?.offers.map(x => x.amount)).toEqual([3900,39800,9900,99800,29900,299800]);
    expect(stripeConfig({ ...env, STRIPE_PRICE_PRO_MONTHLY: "price_1" })).toBeNull();
    expect(stripeConfig({ ...env, STRIPE_SECRET_KEY: "sk_live_fixture" })).toBeNull();
    expect(stripeConfig({ ...env, VERCEL_ENV: "production", STRIPE_LIVE_AUTHORIZED: "1" })).toBeNull();
    expect(stripeConfig({ ...env, NEXT_PUBLIC_SUPABASE_URL: "https://ehtorkecueqatwympgsy.supabase.co" })).toBeNull();
  });
  it("blocks mismatched studio, cross-site requests, forged billing fields and non-owners", async () => {
    expect((await POST(request(checkout, "studio-b"))).status).toBe(403);
    expect((await POST(request(checkout, "studio-a", "https://example.com"))).status).toBe(403);
    expect((await POST(request({ ...checkout, buyer: "other", priceId: "price_1" }))).status).toBe(400);
    expect((await POST(request({ ...checkout, consent: false }))).status).toBe(400);
    auth.mockResolvedValue({ ok: true, active: { studioId: "studio-a", role: "manager" } });
    expect((await POST(request(checkout))).status).toBe(403);
    expect(relay).not.toHaveBeenCalled();
    expect(stripe.accounts.retrieve).not.toHaveBeenCalled();
  });
  it("requires a matching product, price, and a portal that supports period-end cancellation", async () => {
    stripe.prices.retrieve.mockResolvedValueOnce({ ...price, unit_amount: 29900 })
      .mockResolvedValueOnce({ ...price, product: { ...price.product, name: "Another subscription" } });
    for (let i = 0; i < 2; i++) expect((await POST(request(checkout))).status).toBe(409);
    stripe.billingPortal.configurations.retrieve.mockResolvedValueOnce({ ...portal, features: {
      ...portal.features, subscription_cancel: { enabled: true, mode: "immediately" },
    } });
    expect((await POST(request(checkout))).status).toBe(409);
    expect(relay).not.toHaveBeenCalled();
  });
  it("uses only the authenticated studio, buyer and server-side CNY price on retries", async () => {
    relay.mockResolvedValueOnce({ ...binding, customer_id: null }).mockResolvedValueOnce(binding);
    stripe.customers.create.mockResolvedValue({ id: binding.customer_id });
    for (let i = 0; i < 2; i++) {
      const response = await POST(request(checkout));
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(stripe.checkout.sessions.create).toHaveBeenNthCalledWith(i + 1, expect.objectContaining({
        mode: "subscription", customer: binding.customer_id, currency: "cny", adaptive_pricing: { enabled: false },
        allowed_payment_method_types: ["card"], line_items: [{ price: "price_6", quantity: 1 }],
        metadata: { coffee_studio: "studio-a", coffee_buyer: "owner", coffee_checkout: "attempt" },
      }), { idempotencyKey: "coffee-checkout-attempt" });
    }
    expect(stripe.customers.create).toHaveBeenCalledTimes(1);
    expect(relay).toHaveBeenCalledWith(expect.anything(), "customer", "studio-a", "owner",
      { customerId: binding.customer_id, checkoutId: "attempt" });
  });
  it("allows cancellation during a checkout pause but prevents overlapping subscriptions", async () => {
    stripe.subscriptions.list.mockResolvedValue({ data: [{ status: "past_due" }] });
    expect((await POST(request(checkout))).status).toBe(409);
    vi.stubEnv("STRIPE_CHECKOUT_PAUSED", "1");
    expect((await POST(request(checkout))).status).toBe(503);
    relay.mockResolvedValue({ ...binding, subscription_id: "sub_Test" });
    stripe.billingPortal.sessions.create.mockResolvedValue({ url: "https://billing.stripe.com/test" });
    expect((await POST(request({ action: "portal" }))).status).toBe(200);
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });
});

import Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import { eventSubscription, observeSubscription } from "./stripe-events";
import { matchesPrice, stripeConfig, type StripeConfig } from "./stripe-billing";

const ids = { studio: "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa", buyer: "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb",
  attempt: "cccccccc-cccc-4ccc-cccc-cccccccccccc" };
const config = { live: false, offers: [{ id: "price_Pro", plan: "professional", period: "monthly", amount: 9900 }] } as StripeConfig;
const periodEnd = 1900000000;
const price = { id: "price_Pro", active: true, billing_scheme: "per_unit", currency: "cny", unit_amount: 9900, livemode: false,
  recurring: { interval: "month", interval_count: 1, usage_type: "licensed" } } as Stripe.Price;
const event = { type: "invoice.paid", id: "evt_Paid" } as Stripe.Event;

function provider() {
  const subscription = { id: "sub_Fixture", status: "active", livemode: false, collection_method: "charge_automatically",
    customer: "cus_Fixture", latest_invoice: "in_Fixture", cancel_at: null, cancel_at_period_end: false,
    metadata: { coffee_studio: ids.studio, coffee_buyer: ids.buyer, coffee_checkout: ids.attempt },
    items: { data: [{ price, quantity: 1, current_period_end: periodEnd }], has_more: false } };
  const invoice = { id: "in_Fixture", status: "paid", livemode: false, currency: "cny", customer: "cus_Fixture",
    amount_paid: 9900, parent: { subscription_details: { subscription: "sub_Fixture" } },
    lines: { data: [{ amount: 9900, quantity: 1, period: { end: periodEnd },
      pricing: { price_details: { price: price.id } }, parent: { subscription_item_details: { proration: false } } }] } };
  const charge = { livemode: false, paid: true, captured: true, currency: "cny", customer: "cus_Fixture", amount_captured: 9900,
    payment_method_details: { type: "card" }, amount_refunded: 0, disputed: false };
  const payment = { amount_paid: 9900, invoice: invoice.id, payment: { payment_intent: { latest_charge: charge } } };
  const stripe = {
    subscriptions: { retrieve: vi.fn().mockResolvedValue(subscription) },
    invoices: { retrieve: vi.fn().mockResolvedValue(invoice) },
    invoicePayments: { list: vi.fn().mockResolvedValue({ data: [payment], has_more: false }) },
  };
  return { client: stripe as unknown as Stripe, stripe, subscription, invoice, charge };
}

describe("Stripe paid entitlement observations", () => {
  it("requires the expected amount, CNY, recurring term and mode", () => {
    const offer = config.offers[0];
    expect(matchesPrice(price, offer, false)).toBe(true);
    expect(matchesPrice({ ...price, currency: "usd" }, offer, false)).toBe(false);
    expect(matchesPrice({ ...price, unit_amount: 99800 }, offer, false)).toBe(false);
    expect(matchesPrice(price, offer, true)).toBe(false);
    expect(stripeConfig({ STRIPE_BILLING_ENABLED: "1", VERCEL_ENV: "production" })).toBeNull();
  });

  it("checks actual Stripe captured payment before granting on any event", async () => {
    const { client, invoice, stripe } = provider();
    invoice.status = "open";
    const checkout = { ...event, type: "checkout.session.completed" } as Stripe.Event;
    const pending = await observeSubscription(client, config, "sub_Fixture", checkout);
    expect(pending?.evidence).toMatchObject({ status: "pending", endsAt: null });
    expect(stripe.invoicePayments.list).not.toHaveBeenCalled();
    invoice.status = "paid";
    const verified = await observeSubscription(client, config, "sub_Fixture", event);
    expect(verified).toMatchObject({ studio: ids.studio, buyer: ids.buyer,
      evidence: { status: "paid", amountPaid: 9900, endsAt: new Date(periodEnd * 1000).toISOString() } });
  });

  it("does not grant zero-dollar credits, unpaid charges or mismatched accounts", async () => {
    const { client, stripe, charge, invoice } = provider();
    for (const mutate of [() => { charge.paid = false; }, () => { charge.paid = true; charge.customer = "cus_Other"; },
      () => { charge.customer = "cus_Fixture"; invoice.amount_paid = 0; }]) {
      mutate();
      expect((await observeSubscription(client, config, "sub_Fixture", event))?.evidence.status).toBe("review");
    }
    expect(stripe.subscriptions.retrieve).toHaveBeenCalledTimes(3);
  });

  it("re-reads live provider state for a refund, dispute or late invoice", async () => {
    const { client, subscription, charge } = provider();
    charge.amount_refunded = 1;
    expect((await observeSubscription(client, config, "sub_Fixture", event))?.evidence.status).toBe("reversed");
    charge.amount_refunded = 0;
    charge.disputed = true;
    expect((await observeSubscription(client, config, "sub_Fixture", event))?.evidence.status).toBe("reversed");
    subscription.status = "canceled";
    expect((await observeSubscription(client, config, "sub_Fixture", event))?.evidence).toMatchObject({ status: "ended", renews: false });
    const refund = { type: "charge.refunded", data: { object: { payment_intent: "pi_Fixture" } } } as Stripe.Event;
    expect(await eventSubscription(client, refund)).toEqual({ subscriptionId: "sub_Fixture", invoiceId: "in_Fixture" });
  });

  it.each(["charge.refunded", "charge.dispute.created"])("retains the original invoice for a late %s", async type => {
    const { client, subscription, stripe } = provider();
    const incoming = { type, id: "evt_Historical", data: { object: { payment_intent: "pi_Fixture" } } } as Stripe.Event;
    const target = await eventSubscription(client, incoming);
    subscription.latest_invoice = "in_Renewal";
    const record = await observeSubscription(client, config, target!.subscriptionId!, incoming, target!.invoiceId);
    expect(record?.evidence).toMatchObject({ invoiceId: "in_Fixture", status: "stale", observedAt: null, endsAt: null, amountPaid: null });
    expect(stripe.invoices.retrieve).not.toHaveBeenCalledWith("in_Renewal");
  });

  it("verifies an SDK-signed unmodified raw payload and rejects changes", () => {
    const stripe = new Stripe("sk_test_mock");
    const secret = "whsec_fixture";
    const payload = JSON.stringify({ id: "evt_Fixture", type: "invoice.paid", livemode: false });
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
    expect(stripe.webhooks.constructEvent(payload, signature, secret).id).toBe("evt_Fixture");
    expect(() => stripe.webhooks.constructEvent(payload + " ", signature, secret)).toThrow();
  });
});

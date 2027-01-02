import type Stripe from "stripe";
import { idOf, matchesPrice, type StripeConfig } from "./stripe-billing";

const subscriptionEvents = new Set(["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"]);
const invoiceEvents = new Set(["invoice.paid", "invoice.payment_failed"]);

export async function eventSubscription(stripe: Stripe, event: Stripe.Event) {
  if (subscriptionEvents.has(event.type)) return { subscriptionId: (event.data.object as Stripe.Subscription).id };
  if (invoiceEvents.has(event.type)) {
    const invoice = event.data.object as Stripe.Invoice;
    return { subscriptionId: idOf(invoice.parent?.subscription_details?.subscription), invoiceId: invoice.id };
  }
  if (event.type === "checkout.session.completed") {
    return { subscriptionId: idOf(event.data.object.subscription), invoiceId: idOf(event.data.object.invoice) };
  }
  if (event.type !== "charge.refunded" && event.type !== "charge.dispute.created") return;
  const intent = idOf(event.data.object.payment_intent);
  if (!intent) return;
  const payments = await stripe.invoicePayments.list({ payment: { type: "payment_intent", payment_intent: intent },
    status: "paid", limit: 2 });
  if (payments.has_more || payments.data.length !== 1) return;
  const invoiceId = idOf(payments.data[0].invoice);
  if (!invoiceId) return;
  const invoice = await stripe.invoices.retrieve(invoiceId);
  return { subscriptionId: idOf(invoice.parent?.subscription_details?.subscription), invoiceId };
}

export async function observeSubscription(stripe: Stripe, config: StripeConfig, subscriptionId: string, event: Stripe.Event, sourceInvoice?: string) {
  // Re-read provider state for every delivery, including deleted/old events.
  // The observation time is captured before the first read. The database orders overlapping reads.
  const observedAt = new Date().toISOString();
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const studio = subscription.metadata.coffee_studio;
  const buyer = subscription.metadata.coffee_buyer;
  const checkoutId = subscription.metadata.coffee_checkout;
  if (![studio,buyer,checkoutId].every(x => x && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x))) return;
  const item = subscription.items.data.length === 1 && !subscription.items.has_more ? subscription.items.data[0] : undefined;
  const offer = item && config.offers.find(candidate => candidate.id === item.price.id);
  const customerId = idOf(subscription.customer);
  const invoiceId = idOf(subscription.latest_invoice);
  const evidence = { eventType: event.type, eventId: event.id, observedAt, checkoutId,
    subscriptionId, customerId, priceId: item?.price.id, plan: offer?.plan, invoiceId,
    renews: !subscription.cancel_at_period_end && subscription.cancel_at === null,
    status: "review", endsAt: null as string | null, amountPaid: null as number | null, currency: null as string | null };
  if (sourceInvoice && sourceInvoice !== invoiceId) {
    // The existing RPC records observations with no current timestamp as stale.
    // Keep the original invoice for reconciliation without replacing a newer paid period.
    return { studio, buyer, evidence: { ...evidence, invoiceId: sourceInvoice, observedAt: null, status: "stale" } };
  }
  if (!offer || !item || item.quantity !== 1 || !matchesPrice(item.price, offer, config.live) ||
      subscription.livemode !== config.live || subscription.collection_method !== "charge_automatically") {
    return { studio, buyer, evidence };
  }
  if (["canceled","unpaid","incomplete_expired","paused"].includes(subscription.status)) {
    return { studio, buyer, evidence: { ...evidence, status: "ended", renews: false } };
  }
  if (!invoiceId) return { studio, buyer, evidence: { ...evidence, status: "pending" } };
  const invoice = await stripe.invoices.retrieve(invoiceId);
  evidence.amountPaid = invoice.amount_paid;
  evidence.currency = invoice.currency;
  if (idOf(invoice.customer) !== customerId || idOf(invoice.parent?.subscription_details?.subscription) !== subscriptionId ||
      invoice.livemode !== config.live || invoice.currency !== "cny") return { studio, buyer, evidence };
  if (invoice.status !== "paid" || subscription.status !== "active") {
    return { studio, buyer, evidence: { ...evidence, status: event.type === "invoice.payment_failed" || subscription.status === "past_due" ? "failed" : "pending" } };
  }

  // A paid status alone permits credits or out-of-band payments. Require a
  // captured Stripe card payment for this full recurring line and period.
  const lines = invoice.lines.data;
  const line = lines[0];
  if (invoice.amount_paid !== offer.amount || invoice.lines.has_more || lines.length !== 1 ||
      line.amount !== offer.amount || line.quantity !== 1 ||
      idOf(line.pricing?.price_details?.price) !== offer.id ||
      line.parent?.subscription_item_details?.proration !== false ||
      line.period.end !== item.current_period_end) return { studio, buyer, evidence };
  const paid = await stripe.invoicePayments.list({ invoice: invoice.id, status: "paid", limit: 2,
    expand: ["data.payment.payment_intent.latest_charge", "data.payment.charge"] });
  if (paid.has_more || paid.data.length !== 1 || paid.data[0].amount_paid !== offer.amount) return { studio, buyer, evidence };
  const payment = paid.data[0].payment;
  const intent = payment.payment_intent;
  const charge = intent && typeof intent === "object" ? intent.latest_charge : payment.charge;
  if (!charge || typeof charge !== "object" || charge.livemode !== config.live || charge.currency !== "cny" || idOf(charge.customer) !== customerId ||
      charge.payment_method_details?.type !== "card" || !charge.paid || !charge.captured ||
      charge.amount_captured !== offer.amount) return { studio, buyer, evidence };
  if (charge.amount_refunded > 0 || charge.disputed) return { studio, buyer, evidence: { ...evidence, status: "reversed" } };
  return { studio, buyer, evidence: { ...evidence, status: "paid", endsAt: new Date(line.period.end * 1000).toISOString() } };
}

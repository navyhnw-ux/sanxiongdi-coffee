import type Stripe from "stripe";
import { client, stripeConfig, stripeRelay } from "@/services/billing/stripe-billing";
import { eventSubscription, observeSubscription } from "@/services/billing/stripe-events";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const config = stripeConfig();
  if (!config) return new Response(null, { status: 503 });
  const signature = request.headers.get("stripe-signature");
  if (!signature) return new Response(null, { status: 400 });
  const stripe = client(config);
  let event: Stripe.Event;
  try {
    const body = await request.text();
    if (body.length > 1_000_000) return new Response(null, { status: 413 });
    event = stripe.webhooks.constructEvent(body, signature, config.webhook);
    if (event.livemode !== config.live || (event.account && event.account !== config.account)) {
      return new Response(null, { status: 400 });
    }
  } catch {
    return new Response(null, { status: 400 });
  }

  try {
    const account = await stripe.accounts.retrieve(null);
    if (account.id !== config.account) return new Response(null, { status: 503 });
    const subscription = await eventSubscription(stripe, event);
    if (!subscription?.subscriptionId) return new Response(null, { status: 204 });
    const snapshot = await observeSubscription(stripe, config, subscription.subscriptionId, event, subscription.invoiceId);
    if (snapshot) {
      const result = await stripeRelay<{ outcome: string }>(config, "event", snapshot.studio, snapshot.buyer, snapshot.evidence);
      // An unbound observation was not persisted. Ask Stripe to retry instead of silently losing it.
      if (!["paid","reversed","pending","failed","ended","review","stale","duplicate"].includes(result?.outcome)) {
        return new Response(null, { status: 503 });
      }
    }
    return new Response(null, { status: 204 });
  } catch {
    // Stripe retries a non-2xx. Never emit credentials or raw payment payloads.
    return new Response(null, { status: 503 });
  }
}

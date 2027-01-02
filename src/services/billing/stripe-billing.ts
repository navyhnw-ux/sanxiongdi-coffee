import Stripe from "stripe";
import { advertisedPriceMinor, type CommercialPeriod } from "@/domain/billing/commercial-plans";
import type { PaidPlan } from "./nowpay-probe";

const stage = "https://dcxnzyylpzjnalqdpwpt.supabase.co";
const production = "https://ehtorkecueqatwympgsy.supabase.co";
const liveOrigin = "https://app.tbcoffeeos.com";
const plans = { lite: "LITE", professional: "PRO", business: "BUSINESS" } as const;
const periods = ["monthly", "yearly"] as const;
export type StripeOffer = { plan: PaidPlan; period: CommercialPeriod; id: string; amount: number };

export function stripeConfig(env: Record<string, string | undefined> = process.env) {
  const live = env.VERCEL_ENV === "production";
  const database = live ? production : stage;
  const origin = live ? liveOrigin : env.STRIPE_RETURN_ORIGIN;
  const secret = env.STRIPE_SECRET_KEY;
  const key = env.STRIPE_RELAY_KEY;
  const webhook = env.STRIPE_WEBHOOK_SECRET;
  if (env.STRIPE_BILLING_ENABLED !== "1" || (live && env.STRIPE_LIVE_AUTHORIZED !== "1") ||
      (!live && env.VERCEL_ENV !== "preview") || env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") !== database ||
      !origin || (!live && !/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin)) ||
      !secret?.startsWith(live ? "sk_live_" : "sk_test_") ||
      !key || !/^[a-f0-9]{64}$/.test(key) || !webhook?.startsWith("whsec_") ||
      !env.STRIPE_ACCOUNT_ID?.match(/^acct_[A-Za-z0-9]+$/) ||
      !env.STRIPE_PORTAL_CONFIG_ID?.match(/^bpc_[A-Za-z0-9]+$/)) return null;
  const offers = (Object.keys(plans) as PaidPlan[]).flatMap(plan => periods.map(period => ({
    plan, period, id: env[`STRIPE_PRICE_${plans[plan]}_${period.toUpperCase()}`] ?? "",
    amount: advertisedPriceMinor(plan, period),
  })));
  if (new Set(offers.map(offer => offer.id)).size !== 6 || offers.some(offer => !/^price_[A-Za-z0-9]+$/.test(offer.id))) return null;
  return { live, database, origin, secret, key, webhook, offers,
    checkoutPaused: env.STRIPE_CHECKOUT_PAUSED === "1",
    account: env.STRIPE_ACCOUNT_ID, portal: env.STRIPE_PORTAL_CONFIG_ID };
}

export type StripeConfig = NonNullable<ReturnType<typeof stripeConfig>>;
export const client = (config: StripeConfig) => new Stripe(config.secret, { maxNetworkRetries: 1, timeout: 10000 });
export function idOf(value: string | { id: string } | null | undefined) {
  return typeof value === "string" ? value : value?.id;
}

export function matchesPrice(price: Stripe.Price, offer: StripeOffer, live: boolean) {
  return price.id === offer.id && price.livemode === live &&
    price.billing_scheme === "per_unit" && !price.transform_quantity &&
    price.currency === "cny" && price.unit_amount === offer.amount &&
    price.recurring?.interval === (offer.period === "monthly" ? "month" : "year") &&
    price.recurring.interval_count === 1 && price.recurring.usage_type === "licensed";
}

export type StripeBinding = {
  checkout_id: string;
  checkout_until: string;
  price_id: string;
  customer_id: string | null;
  subscription_id: string | null;
  applied_until: string | null;
  status: string;
  renews: boolean;
  history?: { invoice_id: string; amount_paid: number | null; currency: string | null; outcome: string; recorded_at: string }[];
};

export class StripeRelayError extends Error {
  constructor(readonly status: number) { super("Stripe billing relay unavailable"); }
}
export async function stripeRelay<T>(config: StripeConfig, action: string, studio: string, buyer: string, data: object) {
  const response = await fetch(config.database + "/functions/v1/stripe-billing-v12", {
    method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
    headers: { "content-type": "application/json", "x-stripe-relay": config.key },
    body: JSON.stringify({ action, studio, buyer, data }),
  });
  if (!response.ok) throw new StripeRelayError(response.status);
  return await response.json() as T;
}

// Ensure that a customer can stop renewal without forfeiting an already-paid period.
export async function cancellationPortal(stripe: Stripe, config: StripeConfig) {
  const portal = await stripe.billingPortal.configurations.retrieve(config.portal);
  const cancel = portal.features.subscription_cancel;
  return portal.id === config.portal && portal.active && portal.livemode === config.live &&
    cancel.enabled && cancel.mode === "at_period_end" && !portal.features.subscription_update.enabled;
}

export async function checkoutPrice(stripe: Stripe, offer: StripeOffer, config: StripeConfig) {
  if (config.checkoutPaused) return false;
  const [account, price, canCancel] = await Promise.all([
    stripe.accounts.retrieve(null),
    stripe.prices.retrieve(offer.id, { expand: ["product"] }),
    cancellationPortal(stripe, config),
  ]);
  const product = price.product;
  if (!canCancel || typeof product === "string" || product.deleted || !product.active ||
      product.livemode !== config.live) return false;
  const name = { lite: "Lite", professional: "Pro", business: "Business" }[offer.plan];
  const tag = product.metadata.coffee_product;
  const expected = tag ? tag === "coffee_os_" + name.toLowerCase() : product.name === "Coffee OS " + name;
  return expected && account.id === config.account && account.charges_enabled &&
    account.capabilities?.card_payments === "active" && price.active && matchesPrice(price, offer, config.live);
}

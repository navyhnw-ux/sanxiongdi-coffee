import { checkoutSelection } from "@/domain/billing/checkout-selection";
import { jsonError, jsonOk } from "@/lib/api";
import { isSameOriginMutation } from "@/lib/same-origin";
import { verifiedActiveStudio } from "@/lib/studio-auth-v3";
import { cancellationPortal, checkoutPrice, client, stripeConfig, stripeRelay, StripeRelayError, type StripeBinding } from "@/services/billing/stripe-billing";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!isSameOriginMutation(req)) return jsonError("FORBIDDEN", "请求来源无效。", 403);
  const context = await verifiedActiveStudio();
  if (!context.ok) return context.response;
  const studio = context.active.studioId;
  if (context.active.role !== "owner" || req.headers.get("x-expected-studio-id") !== studio) {
    return jsonError("FORBIDDEN", "请核对当前工作室及所有者身份。", 403);
  }
  const config = stripeConfig();
  if (!config) return jsonError("STRIPE_DISABLED", "Stripe 订阅暂未开放。", 503);
  const body = await req.json().catch(() => null);
  const allowed = body?.action === "checkout" ? ["action", "plan", "period", "consent"] : ["action"];
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(key => !allowed.includes(key))) {
    return jsonError("INVALID_INPUT", "请求参数无效。", 400);
  }
  const buyer = context.user.id;
  const stripe = client(config);
  const membershipUrl = config.origin + "/settings/studio/membership";
  try {
    if (body?.action === "status" || body?.action === "portal") {
      const binding = await stripeRelay<StripeBinding | null>(config, "read", studio, buyer, {});
      if (body.action === "status") return privateResponse({ status: binding?.status ?? null,
        endsAt: binding?.applied_until ?? null, renews: binding?.renews ?? false,
        history: binding?.history ?? [], portalAvailable: Boolean(binding?.customer_id && binding.subscription_id) });
      if (!binding?.customer_id || !binding.subscription_id) return jsonError("NOT_FOUND", "当前没有可管理的 Stripe 订阅。", 404);
      const [account, canCancel] = await Promise.all([stripe.accounts.retrieve(null), cancellationPortal(stripe, config)]);
      if (account.id !== config.account || !canCancel) {
        return jsonError("PORTAL_UNAVAILABLE", "订阅管理暂不可用。", 503);
      }
      const session = await stripe.billingPortal.sessions.create({
        customer: binding.customer_id, return_url: membershipUrl, configuration: config.portal,
      });
      return privateResponse({ url: session.url });
    }
    const selection = checkoutSelection(body?.plan, body?.period);
    if (body?.action !== "checkout" || body?.consent !== true || !selection) {
      return jsonError("INVALID_INPUT", "请核对套餐周期并确认自动续费。", 400);
    }
    if (config.checkoutPaused) return jsonError("CHECKOUT_PAUSED", "新订阅暂时关闭，已有订阅仍可管理。", 503);
    const offer = config.offers.find(item => item.plan === selection.plan && item.period === selection.period);
    if (!offer || !await checkoutPrice(stripe, offer, config)) return jsonError("STRIPE_OFFER_UNAVAILABLE", "此档位尚未通过 Stripe 核验。", 409);
    const binding = await stripeRelay<StripeBinding>(config, "begin", studio, buyer, { priceId: offer.id });
    const metadata = { coffee_studio: studio, coffee_buyer: buyer, coffee_checkout: binding.checkout_id };
    const customer = binding.customer_id ?? (await stripe.customers.create({ metadata: { coffee_studio: studio, coffee_buyer: buyer } },
      { idempotencyKey: "coffee-customer-" + studio })).id;
    if (!binding.customer_id) await stripeRelay(config, "customer", studio, buyer,
      { customerId: customer, checkoutId: binding.checkout_id });
    const existing = await stripe.subscriptions.list({ customer, status: "all", limit: 20 });
    if (existing.has_more || existing.data.some(sub => !["canceled","incomplete_expired"].includes(sub.status))) {
      return jsonError("SUBSCRIPTION_EXISTS", "已有 Stripe 订阅，请先核对。", 409);
    }
    const session = await stripe.checkout.sessions.create({
      mode: "subscription", customer, currency: "cny", adaptive_pricing: { enabled: false },
      allowed_payment_method_types: ["card"], line_items: [{ price: offer.id, quantity: 1 }],
      metadata, subscription_data: { metadata }, success_url: membershipUrl, cancel_url: membershipUrl,
      expires_at: Math.floor(Date.parse(binding.checkout_until) / 1000),
    }, { idempotencyKey: "coffee-checkout-" + binding.checkout_id });
    if (!session.url || session.status !== "open") return jsonError("CHECKOUT_NOT_OPEN", "请核对已有结算。", 409);
    return privateResponse({ url: session.url });
  } catch (error) {
    if (error instanceof StripeRelayError && [400,403,409].includes(error.status)) {
      return jsonError("BILLING_CONFLICT", "已有权益或处理中订单，请先核对会员记录。", 409);
    }
    return jsonError("STRIPE_UNAVAILABLE", "Stripe 暂时无法完成核验。", 503);
  }
}

function privateResponse(value: unknown) {
  const response = jsonOk(value);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

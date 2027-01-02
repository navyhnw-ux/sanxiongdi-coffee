import Stripe from "stripe";

const mode = process.argv[2];
const write = process.argv[3] === "--create";
if (write && mode === "live" && process.env.STRIPE_LIVE_CATALOG_AUTHORIZED !== "1") throw Error("Live catalog changes require approval");
const key = process.env.STRIPE_SECRET_KEY;
const accountId = process.env.STRIPE_ACCOUNT_ID;
if (!["test", "live"].includes(mode) || !key?.startsWith(`sk_${mode}_`) ||
    !accountId?.startsWith("acct_")) throw Error("Set a matching Stripe mode, service key and account ID");
const stripe = new Stripe(key, { timeout: 10000, maxNetworkRetries: 1 });
const tiers = [
  { name: "Lite", amounts: { month: 3900, year: 39800 } },
  { name: "Pro", amounts: { month: 9900, year: 99800 } },
  { name: "Business", amounts: { month: 29900, year: 299800 } },
];

try {
  const account = await stripe.accounts.retrieve(null);
  if (account.id !== accountId || !account.charges_enabled ||
    account.capabilities?.card_payments !== "active") throw Error("Account not ready");
  const activeProducts = await stripe.products.list({ active: true, limit: 100 })
    .autoPagingToArray({ limit: 10001 });
  if (activeProducts.length > 10000) throw Error("Catalogue exceeds review limit");
  for (const tier of tiers) {
    const productName = `Coffee OS ${tier.name}`;
    const productKey = "coffee_os_" + tier.name.toLowerCase();
    const candidates = activeProducts.filter(p => p.metadata.coffee_product === productKey || p.name === productName);
    if (candidates.length > 1) throw Error("Duplicate products require review");
    let product = candidates[0];
    if (!product && write) product = await stripe.products.create({ name: productName, metadata: { coffee_product: productKey } },
      { idempotencyKey: productKey });
    if (!product) { console.log(tier.name, "not found"); process.exitCode = 1; continue; }
    if (product.metadata.coffee_product && product.metadata.coffee_product !== productKey) throw Error("Conflicting product tag");
    const prices = await stripe.prices.list({ product: product.id, active: true, limit: 100 })
      .autoPagingToArray({ limit: 1001 });
    if (prices.length > 1000) throw Error("Price list exceeds review limit");
    for (const [interval, amount] of Object.entries(tier.amounts)) {
      const lookupKey = `${productKey}_cny_${interval}_v12`;
      const matches = prices.filter(p => p.billing_scheme === "per_unit" && !p.transform_quantity && p.currency === "cny" && p.unit_amount === amount &&
        p.recurring?.interval === interval && p.recurring.interval_count === 1 && p.recurring.usage_type === "licensed");
      if (matches.length > 1 || prices.some(p => p.lookup_key === lookupKey && !matches.includes(p))) {
        throw Error("Ambiguous or mismatched price requires review");
      }
      let price = matches[0];
      if (!price && write) price = await stripe.prices.create({ product: product.id, currency: "cny", unit_amount: amount,
        recurring: { interval }, lookup_key: lookupKey }, { idempotencyKey: lookupKey });
      if (!price) process.exitCode = 1;
      console.log(tier.name, interval, product.id, price?.id ?? "not found");
    }
  }
} catch (error) {
  // SDK errors can include request details. Keep credential and account data out of CLI output.
  console.error("Stripe catalog verification failed.", error instanceof Stripe.errors.StripeError ? error.code ?? error.type : "Review configuration and duplicates.");
  process.exitCode = 1;
}

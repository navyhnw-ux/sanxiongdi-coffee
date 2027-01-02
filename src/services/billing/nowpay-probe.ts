import { products } from "./nowpay-sync";
import { advertisedPriceMinor, type CommercialPeriod } from "@/domain/billing/commercial-plans";
import { interpretVerifiedNowpayDuration } from "@/domain/billing/nowpay-duration";
import { createNowpayQueryClient } from "./nowpay-query-client";

export type PaidPlan = "lite" | "professional" | "business";
export function paidPlan(value: unknown): PaidPlan | null {
  return value === "lite" || value === "professional" || value === "business" ? value : null;
}
const staging = "https://dcxnzyylpzjnalqdpwpt.supabase.co";
type Env = Record<string, string | undefined>;
export function nowpayQueryConfig(env: Env = process.env) {
  const branch = env.VERCEL_GIT_COMMIT_REF ?? "";
  const allowedBranches = ["chatgpt/os-nowpay-membership-candidate", "codex/v1.1-nowpay-verification", "codex/v1.1-rc", "codex/v1.2-commercial", "codex/v1-stripe-channels"];
  if (env.VERCEL_ENV !== "preview" ||
    !allowedBranches.includes(branch) ||
    env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") !== staging || env.NOWPAY_QUERY_ENABLED !== "1") return null;
  const ids = { lite: env.NOWPAY_LITE_PRODUCT_ID, professional: env.NOWPAY_PRO_PRODUCT_ID, business: env.NOWPAY_BUSINESS_PRODUCT_ID };
  if (["codex/v1.2-commercial", "codex/v1-stripe-channels"].includes(branch) && (Object.keys(products) as PaidPlan[]).some(p => ids[p] !== products[p])) return null;
  if (Object.values(ids).some(v => !v || !/^[A-Za-z0-9_-]{1,128}$/.test(v)) || new Set(Object.values(ids)).size !== 3) return null;
  if (!env.NOWPAY_APP_ID || !env.NOWPAY_APP_PRIVATE_KEY || !env.NOWPAY_ALIPAY_PUBLIC_KEY) return null;
  return {
    ids: ids as Record<PaidPlan, string>,
    credentials: { appId: env.NOWPAY_APP_ID, privateKey: env.NOWPAY_APP_PRIVATE_KEY, alipayPublicKey: env.NOWPAY_ALIPAY_PUBLIC_KEY },
    consultEnabled: env.NOWPAY_CONSULT_ENABLED === "1",
  };
}
function priceMinor(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{1,9}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}
export function summarizeVerifiedCharge(plan: PaidPlan, data: Record<string, unknown>) {
  if (data.code !== "10000" || data.billing_mode !== "ONE_TIME_DURATION" || !Array.isArray(data.charging_options)) {
    return { status: "unavailable" as const, offers: [] };
  }
  const status = data.capability_status === "ENABLED" ? "enabled" as const : "not_for_sale" as const;
  const offers = (["monthly", "yearly"] as const).map(period => {
    const expected = advertisedPriceMinor(plan, period);
    const matches = data.charging_options as unknown[];
    const options = matches.filter((item): item is Record<string, unknown> =>
      !!item && typeof item === "object" && !Array.isArray(item) &&
      (item as Record<string, unknown>).duration_period === (period === "monthly" ? "MONTH" : "YEAR"));
    const option = options.length === 1 ? options[0] : null;
    const actual = priceMinor(option?.price);
    const sku = typeof option?.sku_id === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(option.sku_id) ? option.sku_id : null;
    return { period: period as CommercialPeriod, expectedMinor: expected, actualMinor: actual,
      skuId: sku, matches: actual === expected && sku !== null && (option?.currency === undefined || option.currency === "CNY") };
  });
  return { status, offers };
}
export async function runNowpayProbe(config: NonNullable<ReturnType<typeof nowpayQueryConfig>>, plan: PaidPlan, buyer?: string) {
  const query = createNowpayQueryClient(config.credentials);
  const outProductId = config.ids[plan];
  if (buyer !== undefined) {
    if (!config.consultEnabled) throw new Error("consult_disabled");
    const result = await query("purchase.consult", { outProductId, externalBuyerId: buyer });
    // Never send purchase links or grant a membership from this read-only probe.
    return { plan, decision: interpretVerifiedNowpayDuration(result, Date.now()), entitlementWritten: false };
  }
  const result = await query("charge.query", { outProductId });
  return { plan, ...summarizeVerifiedCharge(plan, result), entitlementWritten: false };
}

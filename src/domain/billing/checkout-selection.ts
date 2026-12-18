import type { CommercialPlanCode, CommercialPeriod } from "./commercial-plans";

/** Only a marketing selection. Never an order, provider offer or entitlement. */
export function checkoutSelection(plan: unknown, period: unknown):
  { plan: Exclude<CommercialPlanCode, "free">; period: CommercialPeriod } | null {
  if (plan !== "lite" && plan !== "professional" && plan !== "business") return null;
  if (period !== "monthly" && period !== "yearly") return null;
  return { plan, period };
}

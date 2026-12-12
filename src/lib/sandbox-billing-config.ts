import { isAbsolute } from "node:path";

export function sandboxBillingConfig() {
  const secret = process.env.BILLING_SANDBOX_WEBHOOK_SECRET?.trim();
  const ledger = process.env.BILLING_SANDBOX_LEDGER_PATH;
  if (process.env.BILLING_SANDBOX_ENABLED !== "1" || process.env.VERCEL_ENV === "production" ||
    !secret || secret.length < 32 || !ledger || !isAbsolute(ledger)) return null;
  return { secret, ledger };
}

import type { SupabaseClient } from "@supabase/supabase-js";
import type { NowpayDurationDecision } from "@/domain/billing/nowpay-duration";
import type { PaidPlan } from "./nowpay-probe";

export const products = {
  lite: "DIRECT_2db4bf32905d3966b16819e71e2c9214",
  professional: "DIRECT_481e6f54850f3b9a8ac36e5cafb2aefc",
  business: "DIRECT_2f4c7563ec333a4bb5e299cf9098af98",
} as const;

const stage = "https://dcxnzyylpzjnalqdpwpt.supabase.co";
export async function syncVerifiedConsult(supabase: SupabaseClient, buyer: string, studio: string,
  plan: PaidPlan, product: string, decision: NowpayDurationDecision) {
  const key = process.env.NOWPAY_VERIFIER_KEY;
  if (process.env.VERCEL_ENV !== "preview" || !["codex/v1.2-commercial", "codex/v1-stripe-channels"].includes(process.env.VERCEL_GIT_COMMIT_REF ?? "") ||
      process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") !== stage || process.env.NOWPAY_SYNC_ENABLED !== "1" ||
      !key || !/^[a-f0-9]{64}$/.test(key) || decision.kind === "unavailable" || products[plan] !== product) return null;
  // Never authorize via getSession. The API has already verified the principal
  // with getUser and the worker verifies this token again before writing.
  const { data } = await supabase.auth.getSession();
  if (!data.session?.access_token) throw new Error("no_session");
  const response = await fetch(stage + "/functions/v1/nowpay-consult-v12", {
    method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12000),
    headers: { authorization: "Bearer " + data.session.access_token, "x-verifier": key, "content-type": "application/json" },
    body: JSON.stringify({ buyer, studio, product, decision }),
  });
  if (!response.ok) throw new Error("sync_unavailable");
  const { state } = await response.json();
  if (!["activated","pending","duplicate","renewed","review"].includes(state)) throw new Error("unknown_state");
  return state as string;
}

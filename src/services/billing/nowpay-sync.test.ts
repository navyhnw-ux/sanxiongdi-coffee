import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { consultWorker } from "../../../supabase/functions/nowpay-consult-v12/index";
import { products } from "./nowpay-sync";
import { nowpayQueryConfig } from "./nowpay-probe";

const origin = "https://dcxnzyylpzjnalqdpwpt.supabase.co";
const key = "a".repeat(64);
const env: Record<string,string> = { SUPABASE_URL: origin,
  SUPABASE_SECRET_KEYS: '{"default":"sb_secret_mock"}', SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_mock"}' };
const request = (verifier: string, buyer = "a") => new Request(origin, { method: "POST",
  headers: { "x-verifier": verifier, authorization: "Bearer fixture" },
  body: JSON.stringify({ buyer, studio: "studio-a", product: products.business, decision: { kind: "purchase_required" } }) });
describe("verified consult relay", () => {
  it("pins product IDs to their plans even if a deployment swaps two", () => {
    const cfg = {VERCEL_ENV:"preview", VERCEL_GIT_COMMIT_REF:"codex/v1.2-commercial", NEXT_PUBLIC_SUPABASE_URL:origin,
      NOWPAY_QUERY_ENABLED:"1", NOWPAY_APP_ID:"test", NOWPAY_APP_PRIVATE_KEY:"test", NOWPAY_ALIPAY_PUBLIC_KEY:"test",
      NOWPAY_BUSINESS_PRODUCT_ID:products.business, NOWPAY_LITE_PRODUCT_ID:products.lite, NOWPAY_PRO_PRODUCT_ID:products.professional};
    expect(nowpayQueryConfig(cfg)).not.toBeNull();
    expect(nowpayQueryConfig({...cfg,NOWPAY_BUSINESS_PRODUCT_ID:products.lite,NOWPAY_LITE_PRODUCT_ID:products.business})).toBeNull();
  });
  it("rejects untrusted reports and rechecks the exact buyer before forwarding", async () => {
    const http = vi.fn().mockImplementation(async (url: string) =>
      Response.json(url.endsWith("/user") ? {id:"a", email_confirmed_at:"verified"} : "pending"));
    const worker = consultWorker(name=>env[name],createHash("sha256").update(key).digest("hex"),http);
    expect((await worker(request("b".repeat(64)))).status).toBe(403);
    expect(http).not.toHaveBeenCalled();
    expect((await worker(request(key,"someone"))).status).toBe(403);
    expect(http).toHaveBeenCalledTimes(1);
    expect(await (await worker(request(key))).json()).toEqual({state:"pending"});
    expect(JSON.parse(http.mock.calls[2][1].body)).toMatchObject({p_buyer:"a",p_product:products.business,p_start:null});
  });
});

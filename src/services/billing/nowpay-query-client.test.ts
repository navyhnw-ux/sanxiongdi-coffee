import { generateKeyPairSync, sign, verify } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createNowpayQueryClient, verifyNowpayEnvelope } from "./nowpay-query-client";
import { nowpayQueryConfig, paidPlan, summarizeVerifiedCharge } from "./nowpay-probe";

const merchant = generateKeyPairSync("rsa", { modulusLength: 2048 });
const provider = generateKeyPairSync("rsa", { modulusLength: 2048 });
const credentials = {
  appId: "2026000000000001",
  privateKey: merchant.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  alipayPublicKey: provider.publicKey.export({ type: "spki", format: "pem" }).toString(),
};
const node = "alipay_aipay_nowpaydirect_charge_query_response";
function envelope(raw: string, name = node) {
  const sig = sign("RSA-SHA256", Buffer.from(raw), provider.privateKey).toString("base64");
  return `{ "${name}": ${raw}, "sign": "${sig}" }`;
}
describe("NowPay isolated query-only adapter", () => {
  it("sends exactly the allowed method, correct snake-case biz and RSA2 signature", async () => {
    const fn = vi.fn<typeof fetch>(async (url, init) => {
      expect(url).toBe("https://openapi.alipay.com/gateway.do");
      expect(init?.redirect).toBe("error");
      const form = new URLSearchParams(String(init?.body));
      expect(form.get("method")).toBe("alipay.aipay.nowpaydirect.charge.query");
      expect(JSON.parse(form.get("biz_content")!)).toEqual({ out_product_id: "test-product" });
      expect(form.get("timestamp")).toBe("2026-12-18 17:00:00");
      const signature = form.get("sign")!;
      form.delete("sign");
      const canonical = Array.from(form.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([k,v]) => k+"="+v).join("&");
      expect(verify("RSA-SHA256", Buffer.from(canonical), merchant.publicKey, Buffer.from(signature,"base64"))).toBe(true);
      return new Response(envelope('{ "code": "10000", "msg": "ok { }" }'));
    });
    const query = createNowpayQueryClient(credentials, fn, () => new Date("2026-12-18T09:00:00Z"));
    expect(await query("charge.query",{outProductId:"test-product"})).toMatchObject({code:"10000"});
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("consult binds only the server supplied app user and product, accepts no callback or purchase operation", async () => {
    const fn = vi.fn<typeof fetch>(async (_, init) => {
      const form = new URLSearchParams(String(init?.body));
      expect(form.get("method")).toBe("alipay.aipay.nowpaydirect.purchase.consult");
      expect(JSON.parse(form.get("biz_content")!)).toEqual({out_product_id:"test-product", external_buyer_id:"app-user-1"});
      return new Response(envelope('{"code":"10000","decision":"DENY"}', "alipay_aipay_nowpaydirect_purchase_consult_response"));
    });
    const query = createNowpayQueryClient(credentials, fn);
    expect(await query("purchase.consult",{outProductId:"test-product",externalBuyerId:"app-user-1"})).toMatchObject({decision:"DENY"});
    await expect(query("purchase.consult",{outProductId:"test-product"})).rejects.toThrow("bad_params");
    await expect(query("purchase.create" as "charge.query",{outProductId:"test-product"})).rejects.toThrow("method_not_allowed");
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("rejects tampered, duplicate, wrong-method and unsigned responses", () => {
    const raw = envelope('{"code":"10000","msg":"https:\\/\\/example.test"}');
    expect(verifyNowpayEnvelope(raw,"charge.query",provider.publicKey)).toMatchObject({code:"10000"});
    for (const bad of [raw.replace("10000","20000"), raw.replace(node,"other_response"), raw.replace('"sign":','"sign":"fake","sign":'),
      '{"'+node+'":{"code":"10000"}}', raw.replace(/"sign": "[^"]+"/,'"sign":"aGVsbG8="')]) {
      expect(()=>verifyNowpayEnvelope(bad,"charge.query",provider.publicKey)).toThrow();
    }
    expect(()=>verifyNowpayEnvelope(raw,"purchase.consult",provider.publicKey)).toThrow();
  });
  it("config is isolated, disabled by default and requires distinct product bindings", () => {
    const env = {VERCEL_ENV:"preview", VERCEL_GIT_COMMIT_REF:"chatgpt/os-nowpay-membership-candidate",
      NEXT_PUBLIC_SUPABASE_URL:"https://dcxnzyylpzjnalqdpwpt.supabase.co", NOWPAY_QUERY_ENABLED:"1",
      NOWPAY_LITE_PRODUCT_ID:"test-lite", NOWPAY_PRO_PRODUCT_ID:"test-pro", NOWPAY_BUSINESS_PRODUCT_ID:"test-business",
      NOWPAY_APP_ID: credentials.appId, NOWPAY_APP_PRIVATE_KEY: credentials.privateKey, NOWPAY_ALIPAY_PUBLIC_KEY: credentials.alipayPublicKey};
    expect(nowpayQueryConfig(env)?.consultEnabled).toBe(false);
    for (const change of [{VERCEL_ENV:"production"},{VERCEL_GIT_COMMIT_REF:"main"},{NOWPAY_QUERY_ENABLED:"0"},{NOWPAY_PRO_PRODUCT_ID:"test-lite"},
      {NOWPAY_APP_PRIVATE_KEY:undefined},{NEXT_PUBLIC_SUPABASE_URL:"https://ehtorkecueqatwympgsy.supabase.co"}]) {
      expect(nowpayQueryConfig({...env,...change})).toBeNull();
    }
    expect(paidPlan("free")).toBeNull();
  });
  it("matches price and unique duration without inventing business annual or accepting wrong mode", () => {
    const data = {code:"10000",billing_mode:"ONE_TIME_DURATION",capability_status:"ENABLED",charging_options:[
      {sku_id:"monthly",price:"299.00",duration_period:"MONTH"}]};
    const result = summarizeVerifiedCharge("business",data);
    expect(result.offers).toEqual([
      {period:"monthly",expectedMinor:29900,actualMinor:29900,skuId:"monthly",matches:true},
      {period:"yearly",expectedMinor:299800,actualMinor:null,skuId:null,matches:false}]);
    expect(summarizeVerifiedCharge("business",{...data,billing_mode:"QUANTITY"}).status).toBe("unavailable");
    expect(summarizeVerifiedCharge("business",{...data,capability_status:"DISABLED"}).status).toBe("not_for_sale");
    expect(summarizeVerifiedCharge("business",{...data,charging_options:[...data.charging_options,...data.charging_options]}).offers[0]?.matches).toBe(false);
    expect(summarizeVerifiedCharge("business",{...data,charging_options:[{...data.charging_options[0],price:"299.01"}]}).offers[0]?.matches).toBe(false);
  });
});

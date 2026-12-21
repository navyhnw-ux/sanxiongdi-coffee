import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { isolatedGateway } from "../../../supabase/functions/mp-gateway-v12/index";

it("rejects direct calls, production and non-QA stores before forwarding to the real auth check", async () => {
  const key = "c".repeat(64);
  const digest = createHash("sha256").update(key).digest("hex");
  const env: Record<string, string> = { SUPABASE_URL: "https://dcxnzyylpzjnalqdpwpt.supabase.co", MP_WECHAT_STOREFRONT_ID: "qa-test" };
  const call = (value: string) => isolatedGateway(name => env[name], digest)(
    new Request(env.SUPABASE_URL + "/functions/v1/mp-gateway-v12/me", { headers: { "x-mp-qa-read-key": value } }));
  expect((await call("")).status).toBe(403);
  expect((await call("d".repeat(64))).status).toBe(403);
  expect((await call(key)).status).toBe(401);
  env.MP_WECHAT_STOREFRONT_ID = "shop";
  expect((await call(key)).status).toBe(403);
  env.MP_WECHAT_STOREFRONT_ID = "qa-test";
  env.SUPABASE_URL = "https://ehtorkecueqatwympgsy.supabase.co";
  expect((await call(key)).status).toBe(403);
});

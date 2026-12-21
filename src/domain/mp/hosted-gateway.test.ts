import { describe, expect, it } from "vitest";
import { MP_HOSTED_ORIGINS, resolveMpGateway } from "./hosted-gateway";

const preview = MP_HOSTED_ORIGINS.preview;
const production = MP_HOSTED_ORIGINS.production;
const path = "/functions/v1/mp-gateway";
const keys = { MP_QA_PUBLIC_READ_KEY: "a".repeat(64), MP_QA_ENTRY_KEY: "b".repeat(64) };
const qa = { VERCEL_ENV: "preview", NEXT_PUBLIC_SUPABASE_URL: preview, MP_CLOUD_GATEWAY_URL: preview + path, ...keys };
const prod = { VERCEL_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: production, MP_CLOUD_GATEWAY_URL: production + path };

describe("hosted gateway isolation", () => {
  it("requires aligned preview database, edge function and distinct QA keys", () => {
    expect(resolveMpGateway(qa)).toBe(preview + path);
    for (const change of [
      { MP_CLOUD_GATEWAY_URL: production + path },
      { NEXT_PUBLIC_SUPABASE_URL: production },
      { NEXT_PUBLIC_SUPABASE_URL: production, MP_CLOUD_GATEWAY_URL: production + path },
      { MP_CLOUD_GATEWAY_URL: preview + "/functions/v1/other" },
      { MP_CLOUD_GATEWAY_URL: preview + path + "?x=y" },
      { MP_CLOUD_GATEWAY_URL: preview + path + "#a" },
      { MP_QA_ENTRY_KEY: undefined }, { MP_QA_PUBLIC_READ_KEY: undefined },
      { MP_QA_ENTRY_KEY: keys.MP_QA_PUBLIC_READ_KEY },
    ]) expect(resolveMpGateway({ ...qa, ...change })).toBeNull();
  });
  it("requires the production project and no QA credentials", () => {
    expect(resolveMpGateway(prod)).toBe(production + path);
    for (const change of [
      { MP_CLOUD_GATEWAY_URL: preview + path },
      { NEXT_PUBLIC_SUPABASE_URL: preview, MP_CLOUD_GATEWAY_URL: preview + path },
      { ...keys }, { MP_QA_ENTRY_KEY: "" },
      { MP_CLOUD_GATEWAY_URL: undefined },
    ]) expect(resolveMpGateway({ ...prod, ...change })).toBeNull();
  });
  it("permits a local HTTPS test gateway and rejects URL query, hash and credentials", () => {
    expect(resolveMpGateway({ MP_CLOUD_GATEWAY_URL: "https://gateway.example.test/mp/" })).toBe("https://gateway.example.test/mp");
    for (const raw of ["http://gateway.example.test", "https://x:y@gateway.example.test", "https://gateway.example.test?x=y", "https://gateway.example.test/#hash"]) {
      expect(resolveMpGateway({ MP_CLOUD_GATEWAY_URL: raw })).toBeNull();
    }
  });
});

it("pins the isolated gateway to the commercial preview only", () => {
  const ref = { VERCEL_GIT_COMMIT_REF: "codex/v1.2-commercial" };
  const isolated = { MP_CLOUD_GATEWAY_URL: preview + path + "-v12" };
  expect(resolveMpGateway({ ...qa, ...ref, ...isolated })).toBe(isolated.MP_CLOUD_GATEWAY_URL);
  expect(resolveMpGateway({ ...qa, ...isolated })).toBeNull();
  expect(resolveMpGateway({ ...prod, ...ref, ...isolated })).toBeNull();
  expect(resolveMpGateway({ ...qa, ...ref })).toBeNull();
});

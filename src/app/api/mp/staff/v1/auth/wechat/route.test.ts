import { afterEach, expect, it, vi } from "vitest";
import { POST } from "./route";
import { MP_HOSTED_ORIGINS } from "@/domain/mp/hosted-gateway";
const make = (suffix = "") => new Request("https://os.example/api/mp/staff/v1/auth/wechat" + suffix, {
  method:"POST", headers:{"Content-Type":"application/json",cookie:"other=secret",authorization:"Bearer staff.jwt.token"},
  body:JSON.stringify({action:"status"}),
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it("never uses the production gateway for preview, or a local fallback", async () => {
  vi.stubEnv("VERCEL_ENV","preview");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL",MP_HOSTED_ORIGINS.preview);
  vi.stubEnv("MP_CLOUD_GATEWAY_URL",MP_HOSTED_ORIGINS.production+"/functions/v1/mp-gateway");
  const upstream = vi.fn();
  vi.stubGlobal("fetch",upstream);
  expect((await POST(make())).status).toBe(503);
  expect(upstream).not.toHaveBeenCalled();
});
it("keeps staff proof out of query strings and never forwards browser cookies", async () => {
  const target = MP_HOSTED_ORIGINS.preview+"/functions/v1/mp-gateway";
  vi.stubEnv("VERCEL_ENV","preview");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL",MP_HOSTED_ORIGINS.preview);
  vi.stubEnv("MP_CLOUD_GATEWAY_URL",target);
  vi.stubEnv("MP_QA_ENTRY_KEY","a".repeat(64));
  vi.stubEnv("MP_QA_PUBLIC_READ_KEY","b".repeat(64));
  const upstream = vi.fn().mockResolvedValue(Response.json({ok:true,value:{linked:false}}));
  vi.stubGlobal("fetch",upstream);
  expect((await POST(make("?code=not-accepted"))).status).toBe(400);
  const res=await POST(make());
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(upstream).toHaveBeenCalledTimes(1);
  const [url,init]=upstream.mock.calls[0];
  expect(url).toBe(target+"/staff/wechat");
  expect(init.headers.get("authorization")).toBe("Bearer staff.jwt.token");
  expect(init.headers.has("cookie")).toBe(false);
});

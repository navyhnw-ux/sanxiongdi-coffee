// Only deploy on Staging. Substitute the digest, never a raw key, when packaging.
import { createGateway } from "../mp-gateway/gateway.ts";

const stage = "https://dcxnzyylpzjnalqdpwpt.supabase.co";
type Env = (name: string) => string | undefined;

export function isolatedGateway(env: Env, digest: string) {
  return async (request: Request) => {
    const key = request.headers.get("x-mp-qa-read-key") ?? "";
    const forbidden = () => Response.json({ ok: false, error: { code: "QA_READ_FORBIDDEN" } },
      { status: 403, headers: { "Cache-Control": "no-store" } });
    if (env("SUPABASE_URL")?.replace(/\/$/, "") !== stage ||
      !env("MP_WECHAT_STOREFRONT_ID")?.startsWith("qa-") || !/^[a-f0-9]{64}$/.test(key)) return forbidden();
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
    if (Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("") !== digest) return forbidden();
    const url = new URL(request.url);
    url.pathname = url.pathname.replace(/^\/(?:functions\/v1\/)?mp-gateway-v12(?=\/|$)/, "/mp-gateway");
    const gateway = createGateway(name => name === "MP_QA_PUBLIC_READ_KEY" ? key : env(name));
    return gateway(new Request(url, request));
  };
}

const deno = (globalThis as typeof globalThis & {
  Deno?: { env: { get: Env }; serve: (handler: (request: Request) => Promise<Response>) => void };
}).Deno;
if (deno) deno.serve(isolatedGateway(name => deno.env.get(name), "STAGING_KEY_SHA256"));

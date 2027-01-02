// No payment creation. Accept verifier output only from the isolated server
// using its own dedicated random credential, plus the buyer's live Auth session.
const origin = "https://dcxnzyylpzjnalqdpwpt.supabase.co";
type Env = (name: string) => string | undefined;
export function consultWorker(env: Env, digest: string, transport: typeof fetch = fetch) {
  return async (req: Request) => {
    const deny = (status = 403) => new Response(null, { status });
    const key = req.headers.get("x-verifier") ?? "";
    const authorization = req.headers.get("authorization") ?? "";
    if (req.method !== "POST" || env("SUPABASE_URL")?.replace(/\/$/, "") !== origin ||
        !/^[0-9a-f]{64}$/.test(key) || !authorization.startsWith("Bearer ")) return deny();
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
    if (Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("") !== digest) return deny();
    try {
      const publishable = JSON.parse(env("SUPABASE_PUBLISHABLE_KEYS") ?? "{}").default;
      const secret = JSON.parse(env("SUPABASE_SECRET_KEYS") ?? "{}").default;
      if (!secret?.startsWith("sb_secret_") || !publishable?.startsWith("sb_publishable_")) return deny(503);
      const auth = await transport(origin + "/auth/v1/user", { headers: { authorization, apikey: publishable },
        signal: AbortSignal.timeout(5000), redirect: "error" });
      if (!auth.ok) return deny();
      const user = await auth.json();
      const report = await req.json();
      if (!user.id || !user.email_confirmed_at || report.buyer !== user.id) return deny();
      const result = await transport(origin + "/rest/v1/rpc/record_nowpay_consult_v12", {
        method: "POST", headers: { apikey: secret, "Content-Type": "application/json" },
        redirect: "error", signal: AbortSignal.timeout(5000),
        body: JSON.stringify({ p_studio: report.studio, p_buyer: user.id, p_product: report.product,
          p_decision: report.decision.kind, p_start: report.decision.startsAt ?? null, p_end: report.decision.endsAt ?? null }),
      });
      if (!result.ok) return deny(409);
      return Response.json({ state: await result.json() }, { headers: { "Cache-Control": "no-store" } });
    } catch { return deny(503); }
  };
}
const deno = (globalThis as typeof globalThis & {
  Deno?: { env: { get: Env }; serve: (handler: (request: Request) => Promise<Response>) => void };
}).Deno;
if (deno) deno.serve(consultWorker(name => deno.env.get(name), deno.env.get("NOWPAY_VERIFIER_KEY_SHA256") ?? ""));

// Deploy with platform JWT gate disabled and a distinct 32-byte random relay credential.
// The Web server authenticates Checkout calls and verifies Stripe signature before relaying.
const deno = (globalThis as typeof globalThis & { Deno?: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
} }).Deno;

if (deno) deno.serve(async request => {
  const deny = (status: number) => new Response(null, { status });
  const token = request.headers.get("x-stripe-relay") ?? "";
  const secret = deno.env.get("STRIPE_EDGE_RELAY_KEY");
  const origin = deno.env.get("SUPABASE_URL")?.replace(/\/$/, "");
  if (request.method !== "POST" || !/^[a-f0-9]{64}$/.test(token) || !secret ||
    !["https://dcxnzyylpzjnalqdpwpt.supabase.co","https://ehtorkecueqatwympgsy.supabase.co"].includes(origin ?? "")) return deny(403);
  let different = token.length ^ secret.length;
  for (let index = 0; index < token.length; index++) different |= token.charCodeAt(index) ^ secret.charCodeAt(index);
  if (different !== 0) return deny(403);
  try {
    const { action, studio, buyer, data } = await request.json();
    if (!["read","begin","customer","event"].includes(action)) return deny(400);
    const apiKey = JSON.parse(deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
    if (!apiKey?.startsWith("sb_secret_")) return deny(503);
    const response = await fetch(origin + "/rest/v1/rpc/stripe_billing_v12", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { apikey: apiKey, "content-type": "application/json" },
      body: JSON.stringify({ p_action: action, p_studio: studio, p_buyer: buyer, p_data: data }),
    });
    if (!response.ok) return deny([400,403,409].includes(response.status) ? response.status : 503);
    return Response.json(await response.json(), { headers: { "cache-control": "no-store" } });
  } catch { return deny(503); }
});

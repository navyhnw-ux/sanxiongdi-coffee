import { sandboxBillingConfig } from "@/lib/sandbox-billing-config";
import { parseSandboxEvent, recordSandboxBillingEvent, verifySandboxEvent } from "@/lib/sandbox-billing";

export const runtime = "nodejs";
const BODY_LIMIT = 8192;

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const parts: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) return Buffer.concat(parts, length);
    length += chunk.value.byteLength;
    if (length > BODY_LIMIT) {
      await reader.cancel();
      return null;
    }
    parts.push(chunk.value);
  }
}

export async function POST(request: Request) {
  const config = sandboxBillingConfig();
  if (!config) return new Response(null, { status: 404 });
  const { secret, ledger } = config;

  const raw = await readBody(request).catch(() => null);
  if (!raw) return Response.json({ error: "invalid_body" }, { status: 400 });
  if (!verifySandboxEvent(raw, request.headers.get("x-sandbox-signature") ?? "",
    request.headers.get("x-sandbox-timestamp") ?? "", secret, Date.now())) {
    return Response.json({ error: "invalid_signature" }, { status: 401 });
  }

  const event = parseSandboxEvent(raw);
  if (!event) return Response.json({ error: "invalid_sandbox_event" }, { status: 400 });
  try {
    const outcome = recordSandboxBillingEvent(ledger, event, raw);
    if (outcome === "conflict" || outcome === "invoice_missing") {
      return Response.json({ sandbox: true, error: outcome }, { status: 409 });
    }
    return Response.json({ sandbox: true, receipt: outcome });
  } catch {
    return Response.json({ sandbox: true, error: "ledger_unavailable" }, { status: 503 });
  }
}

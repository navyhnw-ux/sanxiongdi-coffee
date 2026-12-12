import { jsonError, jsonOk } from "@/lib/api";
import { qaPublicReadHeaders, readMpCloudGatewayUrl } from "@/services/mp/consumer-backend";

type PublicEvent = {
  stage: string;
  title: string;
  occurredAt?: string;
  location?: string;
  note?: string;
};

type PublicTrace = {
  productName: string;
  lotCode: string;
  packedAt?: string;
  events: PublicEvent[];
};

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown, max: number): string | undefined {
  return typeof value === "string" && value.trim() && value.length <= max ? value : undefined;
}

function publicTrace(payload: unknown): PublicTrace | null {
  const envelope = object(payload);
  const value = object(envelope?.value);
  if (envelope?.ok !== true || !value || !Array.isArray(value.events) || value.events.length > 50) return null;
  const productName = text(value.productName, 120);
  const lotCode = text(value.lotCode, 80);
  if (!productName || !lotCode) return null;

  const events: PublicEvent[] = [];
  for (const raw of value.events) {
    const item = object(raw);
    const stage = text(item?.stage, 40);
    const title = text(item?.title, 120);
    if (!stage || !title) return null;
    events.push({
      stage,
      title,
      occurredAt: text(item?.occurredAt, 40),
      location: text(item?.location, 120),
      note: text(item?.note, 500),
    });
  }
  return { productName, lotCode, packedAt: text(value.packedAt, 40), events };
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const missing = () => jsonError("NOT_FOUND", "找不到已发布的咖啡档案，请核对包装追溯码。", 404);
  const unavailable = () => jsonError("TRACE_UNAVAILABLE", "咖啡档案服务暂不可用，请稍后重试。", 503);

  // Public codes are opaque Base64URL tokens, never workbench record IDs.
  if (!/^[A-Za-z0-9_-]{22,32}$/.test(code)) return missing();
  const base = readMpCloudGatewayUrl();
  if (!base) return unavailable();

  const scoped = new URL(req.url).searchParams.getAll("storefront");
  if (scoped.length > 1 || (scoped.length === 1 && !/^[A-Za-z0-9_-]{1,96}$/.test(scoped[0]))) return missing();
  const query = scoped.length === 1 ? `?storefront=${encodeURIComponent(scoped[0])}` : "";
  try {
    const upstream = await fetch(`${base}/trace/${code}${query}`, {
      headers: qaPublicReadHeaders(),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if ([403, 404, 410].includes(upstream.status)) return missing();
    if (upstream.status === 429) {
      const response = jsonError("RATE_LIMITED", "查询过于频繁，请稍后再试。", 429);
      response.headers.set("Cache-Control", "no-store");
      const retryAfter = upstream.headers.get("retry-after");
      if (retryAfter && /^\d{1,4}$/.test(retryAfter)) response.headers.set("Retry-After", retryAfter);
      return response;
    }
    if (!upstream.ok) return unavailable();
    const trace = publicTrace(await upstream.json());
    if (!trace) return unavailable();
    const response = jsonOk(trace);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return unavailable();
  }
}

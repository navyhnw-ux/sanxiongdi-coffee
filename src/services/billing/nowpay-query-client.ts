import { createPrivateKey, createPublicKey, sign, verify, type KeyObject } from "node:crypto";

const GATEWAY = "https://openapi.alipay.com/gateway.do";
const PREFIX = "alipay.aipay.nowpaydirect.";
const MAX_BYTES = 128 * 1024;
export type NowpayMethod = "charge.query" | "purchase.consult";
type Credentials = { appId: string; privateKey: string; alipayPublicKey: string };
type Params = { outProductId: string; externalBuyerId?: string };
type JsonObject = Record<string, unknown>;

function object(value: unknown): value is JsonObject {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function stringEnd(s: string, start: number): number {
  if (s[start] !== '"') throw new Error("invalid_string");
  for (let i = start + 1; i < s.length; i++) {
    if (s[i] === "\\") { i++; continue; }
    if (s[i] === '"') return i + 1;
  }
  throw new Error("invalid_string");
}
function ws(s: string, start: number): number {
  while (start < s.length && /[ \t\r\n]/.test(s[start])) start++;
  return start;
}
function objectEnd(s: string, start: number): number {
  if (s[start] !== "{") throw new Error("invalid_object");
  let depth = 0;
  for (let i = start; i < s.length; i++) {
    if (s[i] === '"') { i = stringEnd(s, i) - 1; continue; }
    if (s[i] === "{") depth++;
    if (s[i] === "}" && --depth === 0) return i + 1;
  }
  throw new Error("invalid_object");
}
/** Extract the precise signed object bytes, never reserialize JSON for verification.
 * Strictly reject duplicate/unknown root keys and alternative response nodes. */
export function verifyNowpayEnvelope(raw: string, method: NowpayMethod, publicKey: KeyObject): JsonObject {
  if (Buffer.byteLength(raw, "utf8") > MAX_BYTES) throw new Error("response_too_large");
  const expected = (PREFIX + method).replaceAll(".", "_") + "_response";
  const parsed: unknown = JSON.parse(raw);
  if (!object(parsed)) throw new Error("invalid_response");
  let at = ws(raw, 0);
  if (raw[at++] !== "{") throw new Error("invalid_response");
  const fields = new Map<string, string>();
  for (;;) {
    at = ws(raw, at);
    if (raw[at] === "}") { at++; break; }
    const ke = stringEnd(raw, at);
    const key = JSON.parse(raw.slice(at, ke)) as string;
    if (![expected, "sign"].includes(key) || fields.has(key)) throw new Error("invalid_envelope");
    at = ws(raw, ke);
    if (raw[at++] !== ":") throw new Error("invalid_envelope");
    at = ws(raw, at);
    const ve = key === expected ? objectEnd(raw, at) : stringEnd(raw, at);
    fields.set(key, raw.slice(at, ve));
    at = ws(raw, ve);
    if (raw[at] === "}") { at++; break; }
    if (raw[at++] !== ",") throw new Error("invalid_envelope");
  }
  if (ws(raw, at) !== raw.length || fields.size !== 2) throw new Error("invalid_envelope");
  const body = fields.get(expected);
  const sigRaw = fields.get("sign");
  if (!body || !sigRaw) throw new Error("invalid_envelope");
  const sig: unknown = JSON.parse(sigRaw);
  if (typeof sig !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(sig) ||
    !verify("RSA-SHA256", Buffer.from(body, "utf8"), publicKey, Buffer.from(sig, "base64"))) {
    throw new Error("invalid_signature");
  }
  const result: unknown = JSON.parse(body);
  if (!object(result)) throw new Error("invalid_body");
  return result;
}
function timestamp(now: Date): string {
  return new Date(now.getTime() + 8 * 3600000).toISOString().slice(0, 19).replace("T", " ");
}
function rsaKey(key: KeyObject): KeyObject {
  if (key.asymmetricKeyType !== "rsa" || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw new Error("invalid_key");
  return key;
}
async function limitedText(response: Response) {
  if (!response.body) throw new Error("empty_response");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); throw new Error("response_too_large"); }
      chunks.push(value);
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
  } finally { reader.releaseLock(); }
}
/** Direct, RSA2 public-key mode, query-only transport. No write/payment methods. */
export function createNowpayQueryClient(credentials: Credentials, fetchImpl: typeof fetch = fetch, clock = () => new Date()) {
  if (!/^\d{10,32}$/.test(credentials.appId)) throw new Error("invalid_app");
  const privateKey = rsaKey(createPrivateKey(credentials.privateKey));
  const publicKey = rsaKey(createPublicKey(credentials.alipayPublicKey));
  return async (method: NowpayMethod, params: Params): Promise<JsonObject> => {
    if (method !== "charge.query" && method !== "purchase.consult") throw new Error("method_not_allowed");
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(params.outProductId) ||
      (method === "purchase.consult" && !/^[A-Za-z0-9_-]{1,128}$/.test(params.externalBuyerId ?? "")) ||
      (method === "charge.query" && params.externalBuyerId !== undefined)) throw new Error("bad_params");
    const biz = method === "charge.query" ? { out_product_id: params.outProductId } :
      { out_product_id: params.outProductId, external_buyer_id: params.externalBuyerId };
    const fields: Record<string, string> = {
      app_id: credentials.appId, method: PREFIX + method, format: "JSON", charset: "utf-8",
      sign_type: "RSA2", timestamp: timestamp(clock()), version: "1.0", biz_content: JSON.stringify(biz),
    };
    const canonical = Object.keys(fields).sort().map(k => k + "=" + fields[k]).join("&");
    fields.sign = sign("RSA-SHA256", Buffer.from(canonical, "utf8"), privateKey).toString("base64");
    const response = await fetchImpl(GATEWAY, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
      body: new URLSearchParams(fields), redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("gateway_unavailable");
    return verifyNowpayEnvelope(await limitedText(response), method, publicKey);
  };
}

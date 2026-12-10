import { jsonError, jsonOk } from "@/lib/api";
import { cloudStorageBlockedResponse, forwardConsumerRequest, qaBffConfigured, selectConsumerBackend } from "@/services/mp/consumer-backend";
import { gateway, mpResponse } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const home = gateway().home();
  const backend = selectConsumerBackend();
  if (backend.mode === "blocked" && qaBffConfigured()) return cloudStorageBlockedResponse();
  if (backend.mode !== "cloud" || !home.ok) return mpResponse(home);

  const url = new URL(req.url);
  url.search = "?limit=6";
  const upstream = await forwardConsumerRequest(backend.baseUrl, "/catalog/products", new Request(url));
  if (!upstream.ok) return upstream;
  const body = await upstream.json().catch(() => null) as { ok?: boolean; value?: { items?: unknown[] } } | null;
  if (!body?.ok || !Array.isArray(body.value?.items)) {
    return jsonError("CATALOG_UNAVAILABLE", "店铺目录暂不可用，请稍后重试", 502);
  }
  const response = jsonOk({ ...home.value, products: body.value.items });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

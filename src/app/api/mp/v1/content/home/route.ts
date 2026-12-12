import { jsonError, jsonOk } from "@/lib/api";
import { cloudStorageBlockedResponse, forwardConsumerRequest, qaBffConfigured, selectConsumerBackend } from "@/services/mp/consumer-backend";
import { menuHomeContent } from "@/domain/mp/home-copy";
import { getRetailLedger } from "@/services/mp/retail-ledger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const home = menuHomeContent([]);
  const backend = selectConsumerBackend();
  if (backend.mode === "blocked") {
    return qaBffConfigured() ? cloudStorageBlockedResponse() : jsonOk(home);
  }
  if (backend.mode === "sqlite") {
    const catalog = getRetailLedger().catalog({ limit: "6" });
    return jsonOk({ ...home, products: catalog.ok ? catalog.value.items : [] });
  }

  const url = new URL(req.url);
  const storefront = url.searchParams.getAll("storefront");
  url.search = "?limit=6";
  for (const id of storefront) url.searchParams.append("storefront", id);
  const upstream = await forwardConsumerRequest(backend.baseUrl, "/catalog/products", new Request(url));
  if (!upstream.ok) return upstream;
  const body = await upstream.json().catch(() => null) as { ok?: boolean; value?: { items?: unknown[] } } | null;
  if (!body?.ok || !Array.isArray(body.value?.items)) {
    return jsonError("CATALOG_UNAVAILABLE", "店铺目录暂不可用，请稍后重试", 502);
  }
  const response = jsonOk({ ...home, products: body.value.items });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

import { gateway, mpResponse } from "../../_lib/http";
import { cloudStorageBlockedResponse, forwardConsumerRequest, qaBffConfigured, selectConsumerBackend } from "@/services/mp/consumer-backend";
import { getRetailLedger } from "@/services/mp/retail-ledger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const selected = selectConsumerBackend();
  const url = new URL(req.url);
  if (selected.mode === "cloud") return forwardConsumerRequest(selected.baseUrl, "/catalog/products", req);
  if (selected.mode === "blocked" && qaBffConfigured()) return cloudStorageBlockedResponse();
  if (selected.mode === "sqlite") {
    return mpResponse(
      getRetailLedger().catalog({
        q: url.searchParams.get("q") ?? undefined,
        cursor: url.searchParams.get("cursor") ?? undefined,
        limit: url.searchParams.get("limit") ?? undefined,
      }),
    );
  }
  return mpResponse(
    gateway().catalog({
      category: url.searchParams.get("category") ?? undefined,
      q: url.searchParams.get("q") ?? undefined,
      cursor: url.searchParams.get("cursor") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
    }),
  );
}

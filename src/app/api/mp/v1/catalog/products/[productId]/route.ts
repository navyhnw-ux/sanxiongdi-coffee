import { mpResponse } from "../../../_lib/http";
import { cloudStorageBlockedResponse, forwardConsumerRequest, selectConsumerBackend } from "@/services/mp/consumer-backend";
import { getRetailLedger } from "@/services/mp/retail-ledger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ productId: string }> }) {
  const { productId } = await ctx.params;
  const selected = selectConsumerBackend();
  if (selected.mode === "cloud") {
    return forwardConsumerRequest(selected.baseUrl, `/catalog/products/${encodeURIComponent(productId)}`, req);
  }
  if (selected.mode === "sqlite") return mpResponse(getRetailLedger().product(productId));
  return cloudStorageBlockedResponse();
}

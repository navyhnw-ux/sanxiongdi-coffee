import { jsonError } from "@/lib/api";
import { relayMerchantOrder } from "@/lib/mp-merchant-gate";
import { selectConsumerBackend } from "@/services/mp/consumer-backend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function relay(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const backend = selectConsumerBackend();
  if (backend.mode !== "cloud") return jsonError("TRACE_UNAVAILABLE", "云端追溯尚未配置", 503);
  const { id } = await params;
  return relayMerchantOrder(backend.baseUrl, `/merchant/trace/${encodeURIComponent(id)}`, req);
}

export { relay as GET, relay as POST, relay as DELETE };

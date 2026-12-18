import { isMiniProgramAuthorization } from "@/domain/mp/access";
import { relayMerchantOrder } from "@/lib/mp-merchant-gate";
import { jsonError, jsonOk } from "@/lib/api";
import {
  cloudMerchantGatewayUnavailableResponse,
  selectConsumerBackend,
} from "@/services/mp/consumer-backend";
import { getRetailLedger } from "@/services/mp/retail-ledger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  if (isMiniProgramAuthorization(request.headers.get("authorization"))) {
    return jsonError("FORBIDDEN", "消费者不能查看全部预烘焙订单", 403);
  }
  const backend = selectConsumerBackend();
  if (backend.mode === "cloud") return relayMerchantOrder(backend.baseUrl, "/merchant/orders", request);
  if (backend.mode === "blocked") {
    return cloudMerchantGatewayUnavailableResponse();
  }
  return jsonOk(getRetailLedger().merchantOrders());
}

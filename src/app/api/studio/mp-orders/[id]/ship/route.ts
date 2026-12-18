import { isMiniProgramAuthorization } from "@/domain/mp/access";
import { mpHttpStatus } from "@/domain/mp/types";
import { jsonError, jsonOk } from "@/lib/api";
import { assertMerchantPreorderWrite, merchantWriteErrorResponse, relayMerchantOrder } from "@/lib/mp-merchant-gate";
import {
  cloudMerchantGatewayUnavailableResponse,
  selectConsumerBackend,
} from "@/services/mp/consumer-backend";
import { getRetailLedger } from "@/services/mp/retail-ledger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (isMiniProgramAuthorization(request.headers.get("authorization"))) {
    return jsonError("FORBIDDEN", "消费者不能发货", 403);
  }
  const backend = selectConsumerBackend();
  const { id } = await ctx.params;
  if (backend.mode === "cloud") return relayMerchantOrder(backend.baseUrl, `/merchant/orders/${encodeURIComponent(id)}/ship`, request);
  if (backend.mode === "blocked") return cloudMerchantGatewayUnavailableResponse();
  try {
    await assertMerchantPreorderWrite();
  } catch (error) {
    const response = merchantWriteErrorResponse(error);
    if (response) return response;
    throw error;
  }
  const result = getRetailLedger().ship(id, await request.json(), request.headers.get("idempotency-key"));
  if (!result.ok) {
    return jsonError(result.error.code, result.error.message, mpHttpStatus(result.error.code), result.error.details);
  }
  return jsonOk(result.value);
}

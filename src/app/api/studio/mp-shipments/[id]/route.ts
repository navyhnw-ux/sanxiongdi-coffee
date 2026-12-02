import { isMiniProgramAuthorization } from "@/domain/mp/access";
import { mpHttpStatus } from "@/domain/mp/types";
import { jsonError, jsonOk } from "@/lib/api";
import { assertMerchantPreorderWrite, merchantWriteErrorResponse } from "@/lib/mp-merchant-gate";
import {
  cloudMerchantGatewayUnavailableResponse,
  selectConsumerBackend,
} from "@/services/mp/consumer-backend";
import { getRetailLedger } from "@/services/mp/retail-ledger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (isMiniProgramAuthorization(request.headers.get("authorization"))) {
    return jsonError("FORBIDDEN", "消费者不能更新物流", 403);
  }
  if (selectConsumerBackend().mode !== "sqlite") return cloudMerchantGatewayUnavailableResponse();
  const { id } = await ctx.params;
  try {
    await assertMerchantPreorderWrite();
  } catch (error) {
    const response = merchantWriteErrorResponse(error);
    if (response) return response;
    throw error;
  }
  const result = getRetailLedger().updateShipment(id, await request.json());
  if (!result.ok) {
    return jsonError(result.error.code, result.error.message, mpHttpStatus(result.error.code));
  }
  return jsonOk(result.value);
}

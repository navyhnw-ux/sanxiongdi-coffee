import { isMiniProgramAuthorization } from "@/domain/mp/access";
import { jsonError, jsonOk } from "@/lib/api";
import {
  assertMerchantPreorderWrite,
  merchantWriteErrorResponse, relayMerchantOrder,
} from "@/lib/mp-merchant-gate";
import {
  cloudMerchantGatewayUnavailableResponse,
  selectConsumerBackend,
} from "@/services/mp/consumer-backend";
import { getRetailLedger } from "@/services/mp/retail-ledger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function rejectConsumer(request: Request) {
  if (!isMiniProgramAuthorization(request.headers.get("authorization"))) return null;
  return jsonError("FORBIDDEN", "消费者不能修改豆单或烘焙进度", 403);
}

export async function GET(request: Request) {
  const rejected = rejectConsumer(request);
  if (rejected) return rejected;
  const selected = selectConsumerBackend();
  if (selected.mode === "cloud") return relayMerchantOrder(selected.baseUrl, "/merchant/catalog", request);
  if (selected.mode !== "sqlite") {
    return cloudMerchantGatewayUnavailableResponse();
  }
  return jsonOk(getRetailLedger().merchantCatalog());
}

export async function POST(request: Request) {
  const rejected = rejectConsumer(request);
  if (rejected) return rejected;
  const selected = selectConsumerBackend();
  if (selected.mode === "cloud") return relayMerchantOrder(selected.baseUrl, "/merchant/catalog", request);
  if (selected.mode !== "sqlite") {
    return cloudMerchantGatewayUnavailableResponse();
  }
  const body = (await request.json()) as { productId?: string; offered?: boolean };
  const productId = body.productId;
  const offered = body.offered;
  if (!productId || typeof offered !== "boolean") {
    return jsonError("INVALID_INPUT", "请指定价目上的品种和是否接受下单");
  }
  try {
    await assertMerchantPreorderWrite();
  } catch (error) {
    const response = merchantWriteErrorResponse(error);
    if (response) return response;
    throw error;
  }
  const result = getRetailLedger().setOffered(productId, offered);
  if (!result.ok) {
    return jsonError(
      result.error.code,
      result.error.message,
      result.error.code === "NOT_FOUND" ? 404 : 400,
    );
  }
  return jsonOk(result.value);
}

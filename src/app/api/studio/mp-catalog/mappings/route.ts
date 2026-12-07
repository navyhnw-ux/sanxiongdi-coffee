import { isMiniProgramAuthorization } from "@/domain/mp/access";
import { listOfficialMenuSkus } from "@/domain/mp/catalog-map";
import { mpHttpStatus } from "@/domain/mp/types";
import { formatCnyMinor } from "@/domain/mp/money";
import { jsonError, jsonOk } from "@/lib/api";
import { assertMerchantPreorderWrite, merchantWriteErrorResponse, relayMerchantOrder } from "@/lib/mp-merchant-gate";
import { cloudStorageBlockedResponse, selectConsumerBackend } from "@/services/mp/consumer-backend";
import { getRetailLedger } from "@/services/mp/retail-ledger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function rejectConsumer(request: Request) {
  if (!isMiniProgramAuthorization(request.headers.get("authorization"))) return null;
  return jsonError("FORBIDDEN", "消费者不能修改规格映射", 403);
}

export async function GET(request: Request) {
  const rejected = rejectConsumer(request);
  if (rejected) return rejected;
  const selected = selectConsumerBackend();
  if (selected.mode === "cloud") return relayMerchantOrder(selected.baseUrl, "/merchant/catalog/mappings", request);
  if (selected.mode !== "sqlite") {
    return jsonOk({
      persistence: "unavailable",
      note: "云端映射还不能在这里保存。未显式映射的规格保持不可售。",
      items: listOfficialMenuSkus().map((sku) => ({
        mpSkuId: sku.mpSkuId,
        mpProductId: sku.mpProductId,
        productName: sku.productName,
        skuName: sku.skuName,
        netWeightGrams: sku.netWeightGrams,
        unitLabel: sku.unitLabel,
        priceMinor: sku.priceMinor,
        priceText: formatCnyMinor(sku.priceMinor),
        mapped: false,
        internalProductId: null,
        internalSkuId: null,
      })),
    });
  }
  return jsonOk({ persistence: "studio-ledger", ...getRetailLedger().merchantMappings() });
}

export async function POST(request: Request) {
  const rejected = rejectConsumer(request);
  if (rejected) return rejected;
  const selected = selectConsumerBackend();
  if (selected.mode === "cloud") return relayMerchantOrder(selected.baseUrl, "/merchant/catalog/mappings", request);
  if (selected.mode !== "sqlite") return cloudStorageBlockedResponse();
  const body = (await request.json()) as { mpSkuId?: string; productId?: string; skuId?: string };
  if (!body.mpSkuId || !body.productId || !body.skuId) {
    return jsonError("INVALID_INPUT", "请同时填写官方规格、内部商品编号和内部规格编号");
  }
  try {
    await assertMerchantPreorderWrite();
  } catch (error) {
    const response = merchantWriteErrorResponse(error);
    if (response) return response;
    throw error;
  }
  const result = getRetailLedger().bindCatalogSku({
    mpSkuId: body.mpSkuId,
    productId: body.productId,
    skuId: body.skuId,
  });
  if (!result.ok) {
    return jsonError(result.error.code, result.error.message, mpHttpStatus(result.error.code));
  }
  return jsonOk(result.value);
}

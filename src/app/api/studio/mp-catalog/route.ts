import { isMiniProgramAuthorization } from "@/domain/mp/access";
import { studioApiRead } from "@/db/runtime";
import { jsonError, jsonOk } from "@/lib/api";
import {
  assertMerchantPreorderWrite,
  merchantWriteErrorResponse,
} from "@/lib/mp-merchant-gate";
import { selectConsumerBackend } from "@/services/mp/consumer-backend";
import { getRetailLedger } from "@/services/mp/retail-ledger";
import { getMpGateway } from "@/services/mp/singleton";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function rejectConsumer(request: Request) {
  if (!isMiniProgramAuthorization(request.headers.get("authorization"))) return null;
  return jsonError("FORBIDDEN", "消费者不能修改豆单或烘焙进度", 403);
}

export async function GET(request: Request) {
  const rejected = rejectConsumer(request);
  if (rejected) return rejected;
  if (selectConsumerBackend().mode === "sqlite") {
    return jsonOk(getRetailLedger().merchantCatalog());
  }
  return studioApiRead(async () => jsonOk(getMpGateway().merchantCatalog()));
}

export async function POST(request: Request) {
  const rejected = rejectConsumer(request);
  if (rejected) return rejected;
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
  const result =
    selectConsumerBackend().mode === "sqlite"
      ? getRetailLedger().setOffered(productId, offered)
      : getMpGateway().merchantSetOffered(productId, offered);
  if (!result.ok) {
    return jsonError(
      result.error.code,
      result.error.message,
      result.error.code === "NOT_FOUND" ? 404 : 400,
    );
  }
  return jsonOk(result.value);
}

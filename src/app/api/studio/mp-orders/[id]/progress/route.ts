import { isMiniProgramAuthorization } from "@/domain/mp/access";
import { mpHttpStatus } from "@/domain/mp/types";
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

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (isMiniProgramAuthorization(request.headers.get("authorization"))) {
    return jsonError("FORBIDDEN", "消费者不能更新烘焙进度", 403);
  }
  const { id } = await ctx.params;
  const body = (await request.json()) as { stage?: unknown };
  try {
    await assertMerchantPreorderWrite();
  } catch (error) {
    const response = merchantWriteErrorResponse(error);
    if (response) return response;
    throw error;
  }
  const ledger = selectConsumerBackend().mode === "sqlite" ? getRetailLedger() : null;
  const result = ledger?.hasOrder(id) ? ledger.advance(id, body.stage) : getMpGateway().merchantAdvance(id, body.stage);
  if (!result.ok) {
    return jsonError(result.error.code, result.error.message, mpHttpStatus(result.error.code));
  }
  return jsonOk(result.value);
}

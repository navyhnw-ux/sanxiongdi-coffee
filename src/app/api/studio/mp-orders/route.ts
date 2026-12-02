import { isMiniProgramAuthorization } from "@/domain/mp/access";
import { studioApiRead } from "@/db/runtime";
import { jsonError, jsonOk } from "@/lib/api";
import { selectConsumerBackend } from "@/services/mp/consumer-backend";
import { getRetailLedger } from "@/services/mp/retail-ledger";
import { getMpGateway } from "@/services/mp/singleton";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  if (isMiniProgramAuthorization(request.headers.get("authorization"))) {
    return jsonError("FORBIDDEN", "消费者不能查看全部预烘焙订单", 403);
  }
  if (selectConsumerBackend().mode === "sqlite") {
    return jsonOk(getRetailLedger().merchantOrders());
  }
  return studioApiRead(async () => jsonOk(getMpGateway().merchantOrders()));
}

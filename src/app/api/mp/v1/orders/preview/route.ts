import { gateway, mpResponse, readJson } from "../../_lib/http";
import {
  forwardConsumerRequest,
  selectConsumerBackend,
} from "@/services/mp/consumer-backend";
import { getRetailLedger } from "@/services/mp/retail-ledger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const selected = selectConsumerBackend();
  if (selected.mode === "cloud") return forwardConsumerRequest(selected.baseUrl, "/orders/preview", req);
  if (selected.mode === "sqlite") {
    return mpResponse(getRetailLedger().previewOrder(req.headers.get("authorization"), await readJson(req)));
  }
  return mpResponse(gateway().previewOrder(req.headers.get("authorization"), await readJson(req)));
}

import {
  cloudStorageBlockedResponse,
  forwardConsumerRequest,
  selectConsumerBackend,
} from "@/services/mp/consumer-backend";
import { getRetailLedger } from "@/services/mp/retail-ledger";
import { mpResponse, readJson } from "../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const selected = selectConsumerBackend();
  if (selected.mode === "blocked") return cloudStorageBlockedResponse();
  if (selected.mode === "cloud") return forwardConsumerRequest(selected.baseUrl, "/orders", req);
  const status = new URL(req.url).searchParams.get("status");
  return mpResponse(getRetailLedger().listOrders(req.headers.get("authorization"), status));
}

export async function POST(req: Request) {
  const selected = selectConsumerBackend();
  if (selected.mode === "blocked") return cloudStorageBlockedResponse();
  if (selected.mode === "cloud") return forwardConsumerRequest(selected.baseUrl, "/orders", req);
  const result = getRetailLedger().createOrder(
    req.headers.get("authorization"),
    await readJson(req),
    req.headers.get("idempotency-key"),
  );
  return mpResponse(result, result.ok ? 201 : 200);
}

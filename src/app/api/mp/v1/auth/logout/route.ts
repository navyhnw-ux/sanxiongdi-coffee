import {
  cloudStorageBlockedResponse,
  forwardConsumerRequest,
  selectConsumerBackend,
} from "@/services/mp/consumer-backend";
import { getRetailLedger } from "@/services/mp/retail-ledger";
import { mpResponse } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const selected = selectConsumerBackend();
  if (selected.mode === "blocked") return cloudStorageBlockedResponse();
  if (selected.mode === "cloud") return forwardConsumerRequest(selected.baseUrl, "/auth/logout", req);
  return mpResponse(getRetailLedger().logout(req.headers.get("authorization")));
}

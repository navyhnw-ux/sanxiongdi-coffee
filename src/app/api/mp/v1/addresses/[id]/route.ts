import {
  cloudStorageBlockedResponse,
  forwardConsumerRequest,
  selectConsumerBackend,
} from "@/services/mp/consumer-backend";
import { getRetailLedger } from "@/services/mp/retail-ledger";
import { mpResponse, readJson } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const selected = selectConsumerBackend();
  const { id } = await ctx.params;
  if (selected.mode === "blocked") return cloudStorageBlockedResponse();
  if (selected.mode === "cloud") return forwardConsumerRequest(selected.baseUrl, `/addresses/${encodeURIComponent(id)}`, req);
  return mpResponse(
    getRetailLedger().updateAddress(
      req.headers.get("authorization"),
      id,
      await readJson(req),
      req.headers.get("idempotency-key"),
    ),
  );
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const selected = selectConsumerBackend();
  const { id } = await ctx.params;
  if (selected.mode === "blocked") return cloudStorageBlockedResponse();
  if (selected.mode === "cloud") return forwardConsumerRequest(selected.baseUrl, `/addresses/${encodeURIComponent(id)}`, req);
  return mpResponse(getRetailLedger().deleteAddress(req.headers.get("authorization"), id));
}

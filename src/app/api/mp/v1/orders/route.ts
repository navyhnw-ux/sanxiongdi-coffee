import { gateway, mpResponse, readJson, previewPersistenceUnavailable } from "../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const status = new URL(req.url).searchParams.get("status");
  return mpResponse(gateway().listOrders(req.headers.get("authorization"), status));
}

export async function POST(req: Request) {
  const blocked = previewPersistenceUnavailable();
  if (blocked) return blocked;
  const result = gateway().createOrder(
    req.headers.get("authorization"),
    await readJson(req),
    req.headers.get("idempotency-key"),
  );
  return mpResponse(result, result.ok ? 201 : 200);
}

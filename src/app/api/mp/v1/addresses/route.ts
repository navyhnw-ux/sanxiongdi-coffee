import { gateway, mpResponse, readJson, previewPersistenceUnavailable } from "../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const blocked = previewPersistenceUnavailable();
  if (blocked) return blocked;
  return mpResponse(gateway().listAddresses(req.headers.get("authorization")));
}

export async function POST(req: Request) {
  const blocked = previewPersistenceUnavailable();
  if (blocked) return blocked;
  return mpResponse(
    gateway().createAddress(
      req.headers.get("authorization"),
      await readJson(req),
      req.headers.get("idempotency-key"),
    ),
  );
}

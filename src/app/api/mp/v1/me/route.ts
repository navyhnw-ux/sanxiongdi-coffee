import { previewPersistenceUnavailable } from "../_lib/http";
import { gateway, mpResponse, previewPersistenceUnavailable } from "../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const blocked = previewPersistenceUnavailable();
  if (blocked) return blocked;
  return mpResponse(gateway().me(req.headers.get("authorization")));
}

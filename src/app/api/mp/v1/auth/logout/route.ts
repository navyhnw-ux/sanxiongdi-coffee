import { previewPersistenceUnavailable } from "../../_lib/http";
import { gateway, mpResponse, previewPersistenceUnavailable } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const blocked = previewPersistenceUnavailable();
  if (blocked) return blocked;
  return mpResponse(gateway().logout(req.headers.get("authorization")));
}

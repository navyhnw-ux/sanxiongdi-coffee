import { previewPersistenceUnavailable } from "../../_lib/http";
import {
  clientIp,
  gateway,
  mpResponse,
  readJson,
  wxEnvFromProcess,
} from "../../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const blocked = previewPersistenceUnavailable();
  if (blocked) return blocked;
  const body = await readJson(req);
  return mpResponse(await gateway().wxLogin(body, wxEnvFromProcess(), clientIp(req)));
}

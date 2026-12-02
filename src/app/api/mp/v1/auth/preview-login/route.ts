import { clientIp, gateway, mpResponse, previewEnvFromProcess, readJson, previewPersistenceUnavailable } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** 仅供 H5 预览。生产默认关闭，且不会创建 Supabase 用户。 */
export async function POST(req: Request) {
  const blocked = previewPersistenceUnavailable();
  if (blocked) return blocked;
  const body = await readJson(req);
  return mpResponse(
    gateway().previewLogin(body, previewEnvFromProcess(), clientIp(req)),
  );
}

import { mpErr } from "@/domain/mp/types";
import { previewAuthAllowed } from "@/domain/mp/wx-login";
import {
  cloudStorageBlockedResponse,
  forwardConsumerRequest,
  selectConsumerBackend,
} from "@/services/mp/consumer-backend";
import { getRetailLedger } from "@/services/mp/retail-ledger";
import { clientIp, mpResponse, previewEnvFromProcess, readJson } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** 仅供本地预览。生产环境没有云端网关时直接拒绝，不会创建 Supabase 用户。 */
export async function POST(req: Request) {
  const selected = selectConsumerBackend();
  if (selected.mode === "blocked") return cloudStorageBlockedResponse();
  if (selected.mode === "cloud") {
    return forwardConsumerRequest(selected.baseUrl, "/auth/preview-login", req);
  }
  if (!previewAuthAllowed(previewEnvFromProcess())) {
    return mpResponse(mpErr("NOT_FOUND", "预览登录未开启"));
  }
  return mpResponse(getRetailLedger().loginPreview(await readJson(req), clientIp(req)));
}

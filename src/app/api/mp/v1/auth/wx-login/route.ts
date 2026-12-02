import { mpErr } from "@/domain/mp/types";
import { exchangeWechatCode } from "@/domain/mp/wx-login";
import {
  cloudStorageBlockedResponse,
  forwardConsumerRequest,
  selectConsumerBackend,
} from "@/services/mp/consumer-backend";
import { getRetailLedger } from "@/services/mp/retail-ledger";
import { clientIp, mpResponse, readJson, wxEnvFromProcess } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const selected = selectConsumerBackend();
  if (selected.mode === "blocked") return cloudStorageBlockedResponse();
  if (selected.mode === "cloud") {
    return forwardConsumerRequest(selected.baseUrl, "/auth/wx-login", req);
  }
  const body = await readJson(req);
  const code = body && typeof body === "object" && !Array.isArray(body) ? (body as { code?: unknown }).code : undefined;
  if (typeof code !== "string") {
    return mpResponse(mpErr("WX_LOGIN_FAILED", "缺少 wx.login 返回的 code"));
  }
  const identity = await exchangeWechatCode(code, wxEnvFromProcess());
  if (!identity.ok) return mpResponse(identity);
  const nickname = body && typeof body === "object" && !Array.isArray(body) ? (body as { nickname?: unknown }).nickname : undefined;
  return mpResponse(
    getRetailLedger().loginWithOpenid({
      openid: identity.value.openid,
      unionid: identity.value.unionid,
      nickname: typeof nickname === "string" ? nickname : null,
      ip: clientIp(req),
    }),
  );
}

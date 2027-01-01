import { readMpCloudGatewayUrl, forwardConsumerRequest } from "@/services/mp/consumer-backend";
import { StaffError, staffFailure } from "@/lib/mp-staff/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const base = readMpCloudGatewayUrl();
  if (!base) return staffFailure(new StaffError("WX_NOT_READY", "微信登录尚未开通，请使用邮箱登录。", 503));
  if (new URL(request.url).search || !request.headers.get("content-type")?.startsWith("application/json")) {
    return staffFailure(new StaffError("INVALID_INPUT", "请通过小程序重新登录。", 400));
  }
  return forwardConsumerRequest(base, "/staff/wechat", request);
}

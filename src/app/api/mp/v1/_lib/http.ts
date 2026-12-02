import { jsonError, jsonOk } from "@/lib/api";
import { mpHttpStatus, type MpResult } from "@/domain/mp/types";
import type { WxLoginEnv } from "@/domain/mp/wx-login";
import { getMpGateway } from "@/services/mp/singleton";

export function mpResponse<T>(result: MpResult<T>, success = 200) {
  if (!result.ok) {
    return jsonError(
      result.error.code,
      result.error.message,
      mpHttpStatus(result.error.code),
      result.error.details,
    );
  }
  return jsonOk(result.value, success);
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return undefined;
  }
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || "local";
}

export function wxEnvFromProcess(): WxLoginEnv {
  return {
    appId: process.env.WECHAT_APPID,
    appSecret: process.env.WECHAT_APPSECRET,
  };
}

export function previewEnvFromProcess(): { NODE_ENV?: string; MP_PREVIEW_AUTH?: string } {
  return {
    NODE_ENV: process.env.NODE_ENV,
    MP_PREVIEW_AUTH: process.env.MP_PREVIEW_AUTH,
  };
}

export function gateway() {
  return getMpGateway();
}

/**
 * MpPreviewStore and .data are development-only. Vercel/serverless disk is
 * ephemeral, so never accept identity/address/order writes as production data.
 * Keep public catalog/quote reads available while cloud persistence is pending.
 */
export function previewPersistenceUnavailable(): Response | null {
  if (process.env.NODE_ENV === "production" || process.env.MP_ALLOW_EPHEMERAL_PERSISTENCE === "0") {
    return jsonError(
      "CLOUD_STORAGE_REQUIRED",
      "该功能的云端持久化尚未启用，请稍后再试。",
      503,
    );
  }
  return null;
}

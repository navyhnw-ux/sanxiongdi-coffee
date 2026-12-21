import { jsonError } from "@/lib/api";
import { MP_HOSTED_ORIGINS, resolveMpGateway } from "@/domain/mp/hosted-gateway";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { previewPersistenceUnavailable } from "@/app/api/mp/v1/_lib/http";

export type ConsumerBackend =
  | { mode: "sqlite" }
  | { mode: "cloud"; baseUrl: string }
  | { mode: "blocked" };

/**
 * 生产、显式禁止临时存储、或已经配置云端工作室时，不能再把消费者身份和订单写进本地预览文件。
 * 只有 HTTPS 云端网关算正式入口。本地 SQLite 仅在未配置云端的开发/测试里和 Web、平板共用。
 */
export function readMpCloudGatewayUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  return resolveMpGateway({
    VERCEL_GIT_COMMIT_REF: env.VERCEL_GIT_COMMIT_REF,
    VERCEL_ENV: env.VERCEL_ENV,
    NEXT_PUBLIC_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL,
    MP_CLOUD_GATEWAY_URL: env.MP_CLOUD_GATEWAY_URL,
    MP_QA_PUBLIC_READ_KEY: env.MP_QA_PUBLIC_READ_KEY,
    MP_QA_ENTRY_KEY: env.MP_QA_ENTRY_KEY,
  });
}

export function selectConsumerBackend(env: NodeJS.ProcessEnv = process.env): ConsumerBackend {
  const cloud = readMpCloudGatewayUrl(env);
  const durableRequired =
    env.NODE_ENV === "production" ||
    env.VERCEL_ENV === "preview" || env.VERCEL_ENV === "production" ||
    env.MP_ALLOW_EPHEMERAL_PERSISTENCE === "0" ||
    qaBffConfigured(env) ||
    isSupabaseConfigured();
  if (durableRequired) {
    return cloud ? { mode: "cloud", baseUrl: cloud } : { mode: "blocked" };
  }
  return { mode: "sqlite" };
}

export function cloudStorageBlockedResponse(): Response {
  const blocked = previewPersistenceUnavailable();
  if (blocked) return blocked;
  return jsonError(
    "CLOUD_STORAGE_REQUIRED",
    "已连接云端工作室，但消费者订单网关尚未配置。为避免把身份和订单写进另一套库，已拒绝保存。",
    503,
  );
}

/**
 * 商家端订单、进度、发货与豆单管理尚未接入消费者云网关。
 * 当消费者端已切换到云端时，必须拒绝回退到 MpGateway 的预览文件。
 */
export function cloudMerchantGatewayUnavailableResponse(): Response {
  return jsonError(
    "CLOUD_MERCHANT_GATEWAY_REQUIRED",
    "商家端订单与豆单管理尚未接入当前云端网关，本次操作未写入本地预览数据。",
    503,
  );
}

export function qaBffConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.MP_QA_PUBLIC_READ_KEY !== undefined || env.MP_QA_ENTRY_KEY !== undefined;
}

export function qaPublicReadHeaders(): Record<string, string> | undefined {
  const secret = process.env.MP_QA_PUBLIC_READ_KEY;
  return secret && /^[a-f0-9]{64}$/.test(secret) ? { "x-mp-qa-read-key": secret } : undefined;
}

export async function forwardConsumerRequest(
  baseUrl: string,
  path: string,
  req: Request,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const catalogueRead = req.method === "GET" && /^\/catalog\/products(?:\/[^/]+)?$/.test(path);
  const isolated = baseUrl === MP_HOSTED_ORIGINS.preview + "/functions/v1/mp-gateway-v12";
  const headers = new Headers(catalogueRead || isolated ? qaPublicReadHeaders() : undefined);
  const authorization = req.headers.get("authorization");
  if (authorization) headers.set("authorization", authorization);
  const idempotency = req.headers.get("idempotency-key");
  if (idempotency) headers.set("idempotency-key", idempotency);
  headers.set("content-type", "application/json");
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const body = hasBody ? await req.text() : undefined;
  try {
    const search = new URL(req.url).search;
    const upstream = await fetchImpl(`${baseUrl}${path}${search}`, {
      method: req.method,
      headers,
      body,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    const text = await upstream.text();
    const retryAfter = upstream.status === 429 ? upstream.headers.get("retry-after") : null;
    return new Response(text, {
      status: upstream.status,
      headers: {
        "content-type": upstream.headers.get("content-type") || "application/json",
        "cache-control": "no-store",
        ...(retryAfter && /^\d{1,4}$/.test(retryAfter) ? { "retry-after": retryAfter } : {}),
      },
    });
  } catch {
    return jsonError("CLOUD_STORAGE_REQUIRED", "云端网关不可达，已拒绝改用本地预览数据。", 503);
  }
}

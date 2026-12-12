import type { GatewayData } from "./commerce.ts";

const headers = { "Cache-Control": "no-store" };
const failures: Record<string, [number, string]> = {
  FORBIDDEN: [403, "只有当前工作室的老板或管理可以发布批次档案"],
  NOT_FOUND: [404, "找不到店铺或批次"],
  INVALID_INPUT: [400, "请确认要发布这批成品的包装记录"],
  TRACE_NOT_ELIGIBLE: [422, "批次需已完成包装、已放行并具备唯一有效的商品映射"],
  TRACE_ALREADY_PUBLISHED: [409, "这批成品已有公开码。请保留旧标签，或撤销后重新签发。"],
  TRACE_UNAVAILABLE: [503, "工作室尚未配置追溯发布店铺"],
};

function fail(code: string) {
  const [status, message] = failures[code];
  return Response.json({ ok: false, error: { code, message } }, { status, headers });
}

function ok(value: unknown) {
  return Response.json({ ok: true, value }, { headers });
}

export function tracePublicationRoute(path: string, method: string) {
  if (!["GET", "POST", "DELETE"].includes(method)) return undefined;
  return /^\/merchant\/trace\/([A-Za-z0-9_-]{1,96})$/.exec(path)?.[1];
}

export async function manageTracePublication(
  request: Request, lotId: string, api: GatewayData, actorId: string, storeId: string | undefined,
  readBody: (request: Request) => Promise<Record<string, unknown> | null>,
  hash: (value: string) => Promise<string>,
) {
  const workspace = new URL(request.url).searchParams.get("workspace") ?? "";
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(workspace)) return fail("FORBIDDEN");
  const member = (await api.rows<{ role: string }>("studio_members", "role", {
    studio_id: `eq.${workspace}`, user_id: `eq.${actorId}`, status: "eq.active",
  }, 1))[0];
  if (!member || !["owner", "manager"].includes(member.role)) return fail("FORBIDDEN");
  if (!storeId || !/^[A-Za-z0-9_-]{1,96}$/.test(storeId)) return fail("TRACE_UNAVAILABLE");
  try {
    if (request.method === "GET") {
      const row = (await api.rows<{ published_at: string }>("mp_trace_publications", "published_at", {
        storefront_id: `eq.${storeId}`, studio_id: `eq.${workspace}`, finished_lot_id: `eq.${lotId}`,
        published_at: "not.is.null", revoked_at: "is.null",
      }, 1))[0];
      return ok({ publishedAt: row?.published_at ?? null });
    }
    const args = { p_actor_id: actorId, p_studio_id: workspace, p_storefront_id: storeId, p_lot_id: lotId };
    if (request.method === "DELETE") {
      await api.rpc("mp_revoke_batch_trace", args);
      return ok({ revoked: true });
    }
    if ((await readBody(request))?.reviewed !== true) return fail("INVALID_INPUT");
    const token = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const codeHash = await hash(token);
    const publishedAt = await api.rpc<string>("mp_publish_batch_trace", { ...args, p_code_hash: codeHash });
    const snapshot = await api.rpc<{ lotCode?: string; productName?: string } | null>(
      "mp_read_public_trace", { p_code_hash: codeHash, p_storefront_id: storeId },
    ).catch(() => null);
    return ok({ code: token, storefront: storeId, publishedAt, lotCode: snapshot?.lotCode, productName: snapshot?.productName });
  } catch (cause) {
    const code = cause instanceof Error ? cause.message : "";
    if (Object.hasOwn(failures, code)) return fail(code);
    throw cause;
  }
}

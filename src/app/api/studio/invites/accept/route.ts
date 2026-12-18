import { isSameOriginMutation } from "@/lib/same-origin";
import { parseActiveStudioId } from "@/lib/active-studio";
import { NextResponse } from "next/server";
import { writeActiveStudioCookie } from "@/lib/active-studio-context";
import { readRetainedAcceptRole } from "@/lib/h1-member-compat";
import { hashInviteToken } from "@/lib/invite-token";
import { verifiedStudioUser } from "@/lib/studio-auth-v3";

function mapRpcError(message: string): { code: string; status: number; message: string } {
  const raw = message.toUpperCase();
  if (raw.includes("UNAUTHENTICATED")) {
    return { code: "UNAUTHENTICATED", status: 401, message: "请先登录" };
  }
  if (raw.includes("NOT_FOUND")) {
    return { code: "NOT_FOUND", status: 404, message: "邀请不存在或已失效" };
  }
  if (raw.includes("REVOKED")) {
    return { code: "REVOKED", status: 410, message: "邀请已撤销" };
  }
  if (raw.includes("USED")) {
    return { code: "USED", status: 409, message: "邀请已被使用" };
  }
  if (raw.includes("EXPIRED")) {
    return { code: "EXPIRED", status: 410, message: "邀请已过期" };
  }
  if (raw.includes("EMAIL_MISMATCH")) {
    return {
      code: "EMAIL_MISMATCH",
      status: 403,
      message: "请使用受邀邮箱登录后再接受",
    };
  }
  if (raw.includes("INVALID_INPUT")) {
    return { code: "INVALID_INPUT", status: 400, message: "缺少邀请令牌" };
  }
  if (raw.includes("MEMBER_LIMIT")) {
    return { code: "MEMBER_LIMIT", status: 409, message: "该工作室成员额度已满，请联系工作室管理员。" };
  }
  if (raw.includes("FORBIDDEN") || raw.includes("STUDIO_INACTIVE")) {
    return { code: "FORBIDDEN", status: 403, message: "当前账号或工作室无法接受邀请。" };
  }
  return { code: "JOIN_FAILED", status: 503, message: "暂时无法处理邀请，请重试。" };
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ ok: false, error: { code: "FORBIDDEN", message: "请求来源无效。" } }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as { token?: string; action?: string } | null;
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(token) || (body?.action !== undefined && body.action !== "accept" && body.action !== "decline")) {
    return NextResponse.json(
      { ok: false, error: { code: "INVALID_INPUT", message: "缺少邀请令牌" } },
      { status: 400 },
    );
  }

  const context = await verifiedStudioUser();
  if (!context.ok) return context.response;
  const { supabase } = context;

  const tokenHash = hashInviteToken(token);
  const decline = body?.action === "decline";
  const { data, error } = await supabase.rpc(decline ? "decline_studio_invite" : "accept_studio_invite", {
    p_token_hash: tokenHash,
  });

  if (error) {
    const mapped = mapRpcError(error.message);
    return NextResponse.json(
      { ok: false, error: { code: mapped.code, message: mapped.message } },
      { status: mapped.status },
    );
  }

  const studioId =
    data && typeof data === "object" && "studioId" in data
      ? String((data as { studioId: string }).studioId)
      : null;
  if (!data?.ok || (!decline && !parseActiveStudioId(studioId))) {
    return NextResponse.json({ ok: false, error: {
      code: "JOIN_UNAVAILABLE", message: "暂时无法确认加入结果，请重试。",
    } }, { status: 503 });
  }
  const role = readRetainedAcceptRole(data);
  const activeStudioId = parseActiveStudioId(studioId);
  if (!decline && activeStudioId) await writeActiveStudioCookie(activeStudioId);

  return NextResponse.json({
    ok: true,
    value: { message: decline ? "已拒绝邀请" : "已加入工作室", studioId, role },
  }, { headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
}

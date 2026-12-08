import { isSameOriginMutation } from "@/lib/same-origin";
import { parseActiveStudioId } from "@/lib/active-studio";
import { NextResponse } from "next/server";
import { writeActiveStudioCookie } from "@/lib/active-studio-context";
import { readRetainedAcceptRole } from "@/lib/h1-member-compat";
import { hashInviteToken } from "@/lib/invite-token";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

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
  return { code: "JOIN_FAILED", status: 400, message };
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ ok: false, error: { code: "FORBIDDEN", message: "请求来源无效。" } }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as { token?: string; action?: string } | null;
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  if (!token) {
    return NextResponse.json(
      { ok: false, error: { code: "INVALID_INPUT", message: "缺少邀请令牌" } },
      { status: 400 },
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      ok: true,
      value: {
        message: "离线预览：已模拟接受邀请（未写入云端）",
        mode: "local",
      },
    });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHENTICATED", message: "请先登录" } },
      { status: 401 },
    );
  }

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
  const role = readRetainedAcceptRole(data);
  const activeStudioId = parseActiveStudioId(studioId);
  if (!decline && activeStudioId) await writeActiveStudioCookie(activeStudioId);

  return NextResponse.json({
    ok: true,
    value: { message: decline ? "已拒绝邀请" : "已加入工作室", studioId, role },
  });
}

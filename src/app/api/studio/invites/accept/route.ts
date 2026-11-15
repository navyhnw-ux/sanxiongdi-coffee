import { NextResponse } from "next/server";
import { hashInviteToken } from "@/lib/invite-token";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const body = (await request.json()) as { token?: string };
  const token = body.token?.trim();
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
        message: "本地预览：已模拟接受邀请（未写入云端）",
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
  const { data: invite, error } = await supabase
    .from("studio_invites")
    .select("id,studio_id,email,role,expires_at,accepted_at,revoked_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (error || !invite) {
    return NextResponse.json(
      { ok: false, error: { code: "NOT_FOUND", message: "邀请不存在或已失效" } },
      { status: 404 },
    );
  }
  if (invite.revoked_at) {
    return NextResponse.json(
      { ok: false, error: { code: "REVOKED", message: "邀请已撤销" } },
      { status: 410 },
    );
  }
  if (invite.accepted_at) {
    return NextResponse.json(
      { ok: false, error: { code: "USED", message: "邀请已被使用" } },
      { status: 409 },
    );
  }
  if (new Date(invite.expires_at).getTime() < Date.now()) {
    return NextResponse.json(
      { ok: false, error: { code: "EXPIRED", message: "邀请已过期" } },
      { status: 410 },
    );
  }
  if (
    user.email &&
    invite.email &&
    user.email.toLowerCase() !== invite.email.toLowerCase()
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "EMAIL_MISMATCH",
          message: "请使用受邀邮箱登录后再接受",
        },
      },
      { status: 403 },
    );
  }

  const { error: memErr } = await supabase.from("studio_members").upsert(
    {
      studio_id: invite.studio_id,
      user_id: user.id,
      role: invite.role,
      status: "active",
      last_active_at: new Date().toISOString(),
    },
    { onConflict: "studio_id,user_id" },
  );
  if (memErr) {
    return NextResponse.json(
      { ok: false, error: { code: "JOIN_FAILED", message: memErr.message } },
      { status: 400 },
    );
  }

  await supabase
    .from("studio_invites")
    .update({ accepted_at: new Date().toISOString() })
    .eq("id", invite.id);

  return NextResponse.json({
    ok: true,
    value: { message: "已加入工作室", studioId: invite.studio_id },
  });
}

import { isSameOriginMutation } from "@/lib/same-origin";
import { NextResponse } from "next/server";
import { deliverStudioInvite } from "@/lib/studio-invite-mail";
import { parseActiveStudioId } from "@/lib/active-studio";
import { generateInviteToken, inviteExpiresAt } from "@/lib/invite-token";
import {
  decideInviteCreate,
  decideInviteRevoke,
  mapMemberWriteError,
  memberErrorBody,
  rejectUnappliedUpdate,
} from "@/lib/h1-member-compat";
import { resolveActiveMembership } from "@/lib/active-studio-context";
import { INVITEABLE_ROLES, type StudioRole } from "@/lib/studio-roles";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { demoInvites, demoStudioMeta } from "@/data/studio-demo";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      ok: true,
      value: { invites: demoInvites, mode: "local" },
    });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHENTICATED", message: "未登录" } },
      { status: 401 },
    );
  }

  const { data, error } = await supabase
    .from("studio_invites")
    .select("id,email,role,expires_at,accepted_at,revoked_at,created_at,studio_id")
    .is("revoked_at", null)
    .is("accepted_at", null)
    .is("declined_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      { ok: false, error: { code: "QUERY_FAILED", message: error.message } },
      { status: 400 },
    );
  }

  return NextResponse.json({ ok: true, value: { invites: data ?? [], mode: "cloud" } });
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ ok: false, error: { code: "FORBIDDEN", message: "请求来源无效。" } }, { status: 403 });
  }
  const body = (await request.json()) as {
    email?: string;
    role?: StudioRole;
    studioId?: string;
  };
  const email = body.email?.trim().toLowerCase();
  const role = body.role ?? "roaster";

  if (!email || email.length > 254 || !/^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/.test(email)) {
    return NextResponse.json(
      { ok: false, error: { code: "INVALID_INPUT", message: "请输入有效邮箱" } },
      { status: 400 },
    );
  }
  if (!INVITEABLE_ROLES.includes(role)) {
    return NextResponse.json(
      { ok: false, error: { code: "INVALID_INPUT", message: "角色不可邀请" } },
      { status: 400 },
    );
  }

  const { token, tokenHash } = generateInviteToken();
  const expiresAt = inviteExpiresAt(7);
  const origin = request.headers.get("origin")!;
  const link = `${origin}/login?invite=${encodeURIComponent(token)}`;

  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      ok: true,
      value: {
        id: `local-${Date.now()}`,
        email,
        role,
        expiresAt: expiresAt.toISOString(),
        link,
        tokenHashPreview: tokenHash.slice(0, 8),
        mode: "local",
        note: "离线预览：链接可复制；未写入云端。",
      },
    });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHENTICATED", message: "未登录" } },
      { status: 401 },
    );
  }

  let studioId = body.studioId?.trim() || undefined;
  if (!studioId) {
    const active = await resolveActiveMembership(supabase, user.id);
    if (!active.ok) {
      return NextResponse.json(
        { ok: false, error: { code: active.code, message: active.message } },
        { status: active.httpStatus },
      );
    }
    studioId = active.studioId;
  }

  const { data: actor, error: actorError } = await supabase
    .from("studio_members")
    .select("role")
    .eq("studio_id", studioId)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  if (actorError) {
    return NextResponse.json(
      { ok: false, error: { code: "QUERY_FAILED", message: actorError.message } },
      { status: 400 },
    );
  }
  const inviteDecision = decideInviteCreate({
    actorRole: actor?.role,
    role,
  });
  if (!inviteDecision.ok) {
    return NextResponse.json(memberErrorBody(inviteDecision), {
      status: inviteDecision.httpStatus,
    });
  }

  const { data, error } = await supabase
    .from("studio_invites")
    .insert({
      studio_id: studioId,
      email,
      role,
      token_hash: tokenHash,
      expires_at: expiresAt.toISOString(),
      invited_by: user.id,
    })
    .select("id,email,role,expires_at")
    .single();

  if (error) {
    return NextResponse.json(
      { ok: false, error: { code: "INSERT_FAILED", message: error.message } },
      { status: 400 },
    );
  }

  const delivery = await deliverStudioInvite(email, link);
  return NextResponse.json({
    ok: true,
    value: {
      ...data,
      link,
      mode: "cloud",
      delivery,
      note: delivery === "sent" ? "邀请邮件已提交发送。" : "邮件未发送，可以复制链接或重新发送。",
      studioId: studioId ?? demoStudioMeta.id,
    },
  });
}

export async function DELETE(request: Request) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ ok: false, error: { code: "FORBIDDEN", message: "请求来源无效。" } }, { status: 403 });
  }
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json(
      { ok: false, error: { code: "INVALID_INPUT", message: "缺少邀请 id" } },
      { status: 400 },
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, value: { id, revoked: true, mode: "local" } });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: "UNAUTHENTICATED", message: "未登录" } },
      { status: 401 },
    );
  }

  const { data: invite, error: readError } = await supabase
    .from("studio_invites")
    .select("id, studio_id")
    .eq("id", id)
    .maybeSingle();
  if (readError) {
    return NextResponse.json(
      { ok: false, error: { code: "QUERY_FAILED", message: readError.message } },
      { status: 400 },
    );
  }
  if (!invite?.studio_id) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "NOT_FOUND", message: "邀请不存在或无权查看" },
      },
      { status: 404 },
    );
  }

  const { data: actor, error: actorError } = await supabase
    .from("studio_members")
    .select("role")
    .eq("studio_id", invite.studio_id)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  if (actorError) {
    return NextResponse.json(
      { ok: false, error: { code: "QUERY_FAILED", message: actorError.message } },
      { status: 400 },
    );
  }
  const revokeDecision = decideInviteRevoke(actor?.role);
  if (!revokeDecision.ok) {
    return NextResponse.json(memberErrorBody(revokeDecision), {
      status: revokeDecision.httpStatus,
    });
  }

  const { data: updated, error } = await supabase
    .from("studio_invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    const mapped = mapMemberWriteError(error.message);
    return NextResponse.json(memberErrorBody(mapped), {
      status: mapped.httpStatus,
    });
  }
  if (!updated) {
    const rejected = rejectUnappliedUpdate();
    return NextResponse.json(memberErrorBody(rejected), {
      status: rejected.httpStatus,
    });
  }
  return NextResponse.json({ ok: true, value: { id, revoked: true } });
}

export async function PATCH(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false, error: { message: "认证服务暂不可用。" } }, { status: 503 });
  }
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ ok: false, error: { message: "请求来源无效。" } }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  const id = typeof body?.id === "string" ? parseActiveStudioId(body.id) : null;
  if (!id) return NextResponse.json({ ok: false, error: { message: "邀请标识无效。" } }, { status: 400 });
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: { message: "请先登录。" } }, { status: 401 });
  const { token, tokenHash } = generateInviteToken();
  const { data, error } = await supabase.rpc("rotate_studio_invite_v2", { p_id: id, p_hash: tokenHash });
  if (error || typeof data?.email !== "string") {
    return NextResponse.json({ ok: false, error: { message: "邀请已结束或当前账号无权重发。" } },
      { status: error?.code === "42501" ? 403 : 409 });
  }
  const link = new URL("/invite/accept", request.headers.get("origin")!);
  link.searchParams.set("token", token);
  const delivery = await deliverStudioInvite(data.email, link.href);
  return NextResponse.json({ ok: true, value: { delivery, link: link.href } });
}

import { isSameOriginMutation } from "@/lib/same-origin";
import { deliverStudioInvite } from "@/lib/studio-invite-mail";
import { parseActiveStudioId } from "@/lib/active-studio";
import { generateInviteToken } from "@/lib/invite-token";
import { decideInviteCreate, decideInviteRevoke, memberErrorBody } from "@/lib/h1-member-compat";
import { canManageMembers, INVITEABLE_ROLES, type StudioRole } from "@/lib/studio-roles";
import { verifiedActiveStudio } from "@/lib/studio-auth-v3";
import { NextResponse } from "next/server";
import { jsonError, jsonOk } from "@/lib/api";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { demoInvites } from "@/data/studio-demo";

type InviteRow = { id: string; email: string; role: StudioRole; studio_id: string; expires_at: string };

function privateResponse<T>(value: T) {
  const response = jsonOk(value);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

function inviteFailure(error: { code: string; message: string } | null) {
  if (error?.message === "INVITE_RATE_LIMIT") {
    return jsonError("INVITE_RATE_LIMIT", "邀请操作过于频繁，请稍后重试。", 429);
  }
  if (error?.code === "42501") return jsonError("FORBIDDEN", "当前账号无权管理此工作室的邀请。", 403);
  if (error?.code === "P0002") return jsonError("NOT_FOUND", "当前工作室没有该邀请。", 404);
  if (error?.code === "22023") return jsonError("INVALID_INPUT", "邀请内容无效。");
  if (error?.code === "23505") return jsonError("INVITE_EXISTS", "已有待接受的邀请，请从邀请列表重发。", 409);
  if (error?.code === "23514") return jsonError("INVITE_CLOSED", "该邀请已结束。", 409);
  return jsonError("INVITE_UNAVAILABLE", "暂时无法处理邀请，请重试。", 503);
}

async function invitationLink(request: Request, invite: InviteRow, token: string) {
  const url = new URL("/invite/accept", request.headers.get("origin")!);
  url.searchParams.set("token", token);
  const link = url.href;
  const delivery = await deliverStudioInvite(invite.email, link);
  return privateResponse({
    ...invite, link, mode: "cloud", delivery, studioId: invite.studio_id,
    note: delivery === "sent" ? "邀请邮件已提交发送。" : "邮件未发送，可以复制链接或重新发送。",
  });
}

function studioChanged(expected: unknown, active: string): boolean {
  return expected != null && (typeof expected !== "string" || parseActiveStudioId(expected) !== active);
}

export async function GET(request?: Request) {
  if (process.env.NODE_ENV !== "production" && !isSupabaseConfigured()) {
    return privateResponse({ invites: demoInvites, mode: "local" });
  }
  const context = await verifiedActiveStudio();
  if (!context.ok) return context.response;
  const { active, supabase } = context;
  const expected = request ? new URL(request.url).searchParams.get("studioId") : undefined;
  if (studioChanged(expected, active.studioId)) {
    return jsonError("STUDIO_CHANGED", "当前工作室已切换，请刷新后重试。", 409);
  }
  if (!canManageMembers(active.role)) return privateResponse({ invites: [], studioId: active.studioId, mode: "cloud" });


  const { data, error } = await supabase.from("studio_invites")
    .select("id,email,role,expires_at,accepted_at,revoked_at,created_at,studio_id")
    .eq("studio_id", active.studioId)
    .is("revoked_at", null).is("accepted_at", null).is("declined_at", null)
    .order("created_at", { ascending: false });
  return error ? inviteFailure(error) : privateResponse({ invites: data ?? [], studioId: active.studioId, mode: "cloud" });
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("FORBIDDEN", "请求来源无效。", 403);
  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const role = body?.role ?? "roaster";
  if (!email || email.length > 254 || !/^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/.test(email)) {
    return jsonError("INVALID_INPUT", "请输入有效邮箱。");
  }
  if (!INVITEABLE_ROLES.includes(role)) return jsonError("INVALID_INPUT", "角色不可邀请。");
  const context = await verifiedActiveStudio();
  if (!context.ok) return context.response;
  const { active, supabase } = context;
  if (studioChanged(body.studioId, active.studioId)) {
    return jsonError("STUDIO_CHANGED", "当前工作室已切换，请刷新后重试。", 409);
  }
  const decision = decideInviteCreate({ actorRole: active.role, role });
  if (!decision.ok) return NextResponse.json(memberErrorBody(decision), { status: decision.httpStatus });

  const { token, tokenHash } = generateInviteToken();
  const { data, error } = await supabase.rpc("create_studio_invite_v3", {
    p_studio_id: active.studioId, p_email: email, p_role: role, p_hash: tokenHash,
  });
  return error || !data ? inviteFailure(error) : invitationLink(request, data, token);
}

export async function DELETE(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("FORBIDDEN", "请求来源无效。", 403);
  const { searchParams } = new URL(request.url);
  const id = parseActiveStudioId(searchParams.get("id"));
  if (!id) return jsonError("INVALID_INPUT", "邀请标识无效。");
  const context = await verifiedActiveStudio();
  if (!context.ok) return context.response;
  if (studioChanged(searchParams.get("studioId"), context.active.studioId)) {
    return jsonError("STUDIO_CHANGED", "当前工作室已切换，请刷新后重试。", 409);
  }
  const decision = decideInviteRevoke(context.active.role);
  if (!decision.ok) return NextResponse.json(memberErrorBody(decision), { status: decision.httpStatus });
  const { error } = await context.supabase.rpc("revoke_studio_invite_v3", {
    p_studio_id: context.active.studioId, p_id: id,
  });
  return error ? inviteFailure(error) : privateResponse({ id, revoked: true });
}

export async function PATCH(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("FORBIDDEN", "请求来源无效。", 403);
  const body = await request.json().catch(() => null);
  const id = typeof body?.id === "string" ? parseActiveStudioId(body.id) : null;
  if (!id) return jsonError("INVALID_INPUT", "邀请标识无效。");
  const context = await verifiedActiveStudio();
  if (!context.ok) return context.response;
  if (studioChanged(body.studioId, context.active.studioId)) {
    return jsonError("STUDIO_CHANGED", "当前工作室已切换，请刷新后重试。", 409);
  }
  const decision = decideInviteRevoke(context.active.role);
  if (!decision.ok) return NextResponse.json(memberErrorBody(decision), { status: decision.httpStatus });
  const { token, tokenHash } = generateInviteToken();
  const { data, error } = await context.supabase.rpc("rotate_studio_invite_v3", {
    p_studio_id: context.active.studioId, p_id: id, p_hash: tokenHash,
  });
  return error || !data ? inviteFailure(error) : invitationLink(request, data, token);
}

import { isSameOriginMutation } from "@/lib/same-origin";
import { NextResponse } from "next/server";
import { isMiniProgramAuthorization } from "@/domain/mp/access";
import { demoMembers, demoStudioMeta } from "@/data/studio-demo";
import {
  decideMemberMutation,
  mapMemberWriteError,
  memberErrorBody,
  parseMemberPatchBody,
  rejectUnappliedUpdate,
} from "@/lib/h1-member-compat";
import { resolveActiveMembership } from "@/lib/active-studio-context";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { StudioRole } from "@/lib/studio-roles";

function rejectConsumerSession(request?: Request) {
  if (!isMiniProgramAuthorization(request?.headers.get("authorization"))) return null;
  return NextResponse.json(
    {
      ok: false,
      error: { code: "FORBIDDEN", message: "消费者身份不能查看工作室成员" },
    },
    { status: 403 },
  );
}

export async function GET(request?: Request) {
  const rejected = rejectConsumerSession(request);
  if (rejected) return rejected;
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      ok: true,
      value: {
        studio: demoStudioMeta,
        members: demoMembers,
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
      { ok: false, error: { code: "UNAUTHENTICATED", message: "未登录" } },
      { status: 401 },
    );
  }

  const active = await resolveActiveMembership(supabase, user.id);
  if (!active.ok) {
    return NextResponse.json(
      { ok: false, error: { code: active.code, message: active.message } },
      { status: active.httpStatus },
    );
  }

  const { data: members, error } = await supabase
    .from("studio_members")
    .select("id,user_id,role,status,last_active_at,created_at")
    .eq("studio_id", active.studioId)
    .neq("status", "removed")
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json(
      { ok: false, error: { code: "QUERY_FAILED", message: error.message } },
      { status: 400 },
    );
  }

  return NextResponse.json({
    ok: true,
    value: {
      studio: {
        id: active.studioId,
        name: active.studioName ?? "工作室",
        role: active.role,
      },
      members: (members ?? []).map((m) => ({
        id: m.id,
        name: m.user_id.slice(0, 8),
        email: "",
        role: m.role as StudioRole,
        status: m.status,
        lastActiveAt: m.last_active_at,
      })),
      mode: "cloud",
    },
  });
}

export async function PATCH(request: Request) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ ok: false, error: { code: "FORBIDDEN", message: "请求来源无效。" } }, { status: 403 });
  }
  const rejected = rejectConsumerSession(request);
  if (rejected) return rejected;
  const body = (await request.json()) as {
    memberId?: string;
    role?: string;
    status?: string;
  };

  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      ok: true,
      value: { ...body, mode: "local" },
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

  const parsed = parseMemberPatchBody(body);
  if (!parsed.ok) {
    return NextResponse.json(memberErrorBody(parsed), {
      status: parsed.httpStatus,
    });
  }

  const { data: target, error: targetError } = await supabase
    .from("studio_members")
    .select("id, studio_id, role, status")
    .eq("id", parsed.memberId)
    .maybeSingle();
  if (targetError) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "QUERY_FAILED", message: targetError.message },
      },
      { status: 400 },
    );
  }
  if (!target?.studio_id) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "NOT_FOUND", message: "成员不存在或无权查看" },
      },
      { status: 404 },
    );
  }

  const { data: actor, error: actorError } = await supabase
    .from("studio_members")
    .select("role")
    .eq("studio_id", target.studio_id)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  if (actorError) {
    return NextResponse.json(
      { ok: false, error: { code: "QUERY_FAILED", message: actorError.message } },
      { status: 400 },
    );
  }

  const decision = decideMemberMutation({
    actorRole: actor?.role,
    targetRole: String(target.role ?? ""),
    nextRole: parsed.role,
    nextStatus: parsed.status,
  });
  if (!decision.ok) {
    return NextResponse.json(memberErrorBody(decision), {
      status: decision.httpStatus,
    });
  }

  const patch: Record<string, string> = {};
  if (parsed.role) patch.role = parsed.role;
  if (parsed.status) patch.status = parsed.status;

  const { data: updated, error } = await supabase
    .from("studio_members")
    .update(patch)
    .eq("id", parsed.memberId)
    .select("id, role, status")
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

  return NextResponse.json({
    ok: true,
    value: {
      id: updated.id,
      role: updated.role,
      status: updated.status,
    },
  });
}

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
import { jsonError } from "@/lib/api";
import { parseActiveStudioId } from "@/lib/active-studio";
import { verifiedActiveStudio } from "@/lib/studio-auth-v3";
import { isSupabaseConfigured } from "@/lib/supabase/env";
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
  if (process.env.NODE_ENV !== "production" && !isSupabaseConfigured()) {
    return NextResponse.json({
      ok: true,
      value: {
        studio: demoStudioMeta,
        members: demoMembers,
        mode: "local",
      },
    });
  }

  const context = await verifiedActiveStudio();
  if (!context.ok) return context.response;
  const { supabase, active } = context;

  const { data: members, error } = await supabase
    .from("studio_members")
    .select("id,user_id,role,status,last_active_at,created_at")
    .eq("studio_id", active.studioId)
    .neq("status", "removed")
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json(
      { ok: false, error: { code: "QUERY_FAILED", message: "暂时无法读取成员，请重试。" } },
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
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(request: Request) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ ok: false, error: { code: "FORBIDDEN", message: "请求来源无效。" } }, { status: 403 });
  }
  const rejected = rejectConsumerSession(request);
  if (rejected) return rejected;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return jsonError("INVALID_INPUT", "成员变更内容无效。");
  if (process.env.NODE_ENV !== "production" && !isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, value: { ...body, mode: "local" } });
  }
  const parsed = parseMemberPatchBody(body);
  if (!parsed.ok) {
    return NextResponse.json(memberErrorBody(parsed), {
      status: parsed.httpStatus,
    });
  }

  const context = await verifiedActiveStudio();
  if (!context.ok) return context.response;
  const { supabase, active } = context;
  if (body.studioId != null &&
    (typeof body.studioId !== "string" || parseActiveStudioId(body.studioId) !== active.studioId)) {
    return jsonError("STUDIO_CHANGED", "当前工作室已切换，请刷新后重试。", 409);
  }
  const { data: target, error: targetError } = await supabase
    .from("studio_members")
    .select("id, studio_id, role, status")
    .eq("id", parsed.memberId)
    .eq("studio_id", active.studioId)
    .maybeSingle();
  if (targetError) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "QUERY_FAILED", message: "暂时无法读取成员，请重试。" },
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

  const decision = decideMemberMutation({
    actorRole: active.role,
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
    .eq("studio_id", active.studioId)
    .select("id, role, status")
    .maybeSingle();

  if (error?.message === "MEMBER_LIMIT") {
    return jsonError("MEMBER_LIMIT", "该工作室成员额度已满。", 409);
  }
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

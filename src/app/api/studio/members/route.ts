import { NextResponse } from "next/server";
import { demoMembers, demoStudioMeta } from "@/data/studio-demo";
import {
  decideMemberMutation,
  mapMemberWriteError,
  memberErrorBody,
  parseMemberPatchBody,
  rejectUnappliedUpdate,
} from "@/lib/h1-member-compat";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { StudioRole } from "@/lib/studio-roles";

export async function GET() {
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

  const { data: membership } = await supabase
    .from("studio_members")
    .select("studio_id,role,studios(id,name)")
    .eq("user_id", user.id)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();

  if (!membership?.studio_id) {
    return NextResponse.json(
      { ok: false, error: { code: "NO_STUDIO", message: "尚未加入工作室" } },
      { status: 404 },
    );
  }

  const { data: members, error } = await supabase
    .from("studio_members")
    .select("id,user_id,role,status,last_active_at,created_at")
    .eq("studio_id", membership.studio_id)
    .neq("status", "removed")
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json(
      { ok: false, error: { code: "QUERY_FAILED", message: error.message } },
      { status: 400 },
    );
  }

  const studio = Array.isArray(membership.studios)
    ? membership.studios[0]
    : membership.studios;

  return NextResponse.json({
    ok: true,
    value: {
      studio: {
        id: membership.studio_id,
        name: (studio as { name?: string } | null)?.name ?? "工作室",
        role: membership.role as StudioRole,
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

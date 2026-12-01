import { NextResponse } from "next/server";
import { isMiniProgramAuthorization } from "@/domain/mp/access";
import { demoMembers, demoStudioMeta } from "@/data/studio-demo";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { StudioRole } from "@/lib/studio-roles";

function rejectConsumerSession(request: Request) {
  if (!isMiniProgramAuthorization(request.headers.get("authorization"))) return null;
  return NextResponse.json(
    {
      ok: false,
      error: { code: "FORBIDDEN", message: "消费者身份不能查看工作室成员" },
    },
    { status: 403 },
  );
}

export async function GET(request: Request) {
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
  const rejected = rejectConsumerSession(request);
  if (rejected) return rejected;
  const body = (await request.json()) as {
    memberId?: string;
    role?: StudioRole;
    status?: "active" | "removed";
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

  if (!body.memberId) {
    return NextResponse.json(
      { ok: false, error: { code: "INVALID_INPUT", message: "缺少成员 id" } },
      { status: 400 },
    );
  }

  const patch: Record<string, string> = {};
  if (body.role) patch.role = body.role;
  if (body.status) patch.status = body.status;

  const { error } = await supabase
    .from("studio_members")
    .update(patch)
    .eq("id", body.memberId);

  if (error) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "FORBIDDEN", message: error.message || "权限不足" },
      },
      { status: 403 },
    );
  }

  return NextResponse.json({ ok: true, value: { id: body.memberId, ...patch } });
}

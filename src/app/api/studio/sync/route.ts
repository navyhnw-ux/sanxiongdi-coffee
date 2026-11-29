import { NextResponse } from "next/server";
import { demoSyncState } from "@/data/studio-demo";
import { resolveActiveMembership } from "@/lib/active-studio-context";
import { isSupabaseConfigured, getSupabaseUrl } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      ok: true,
      value: {
        ...demoSyncState,
        mode: "local",
        online: true,
        reason: null,
      },
    });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({
      ok: true,
      value: {
        ...demoSyncState,
        mode: "cloud",
        projectUrl: getSupabaseUrl(),
        userEmail: null,
        reason: "未登录",
        online: true,
      },
    });
  }

  const active = await resolveActiveMembership(supabase, user.id);

  return NextResponse.json({
    ok: true,
    value: {
      mode: "cloud",
      projectUrl: getSupabaseUrl(),
      userEmail: user.email ?? null,
      studioName: active.ok ? active.studioName : null,
      studioId: active.ok ? active.studioId : null,
      role: active.ok ? active.role : null,
      activeStudio: active.ok,
      reason: active.ok ? null : active.message,
      lastPullAt: new Date().toISOString(),
      lastPushAt: new Date().toISOString(),
      pendingChanges: 0,
      online: true,
      devices: demoSyncState.devices,
      conflicts: [],
    },
  });
}

export async function POST() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      ok: true,
      value: {
        syncedAt: new Date().toISOString(),
        mode: "local",
        message: "当前为离线预览，无需云端同步",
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

  await supabase
    .from("studio_members")
    .update({ last_active_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .eq("studio_id", active.studioId)
    .eq("status", "active");

  return NextResponse.json({
    ok: true,
    value: {
      syncedAt: new Date().toISOString(),
      mode: "cloud",
      message: "已触发同步心跳；业务数据经 JWT + RLS 拉取/写回。",
    },
  });
}

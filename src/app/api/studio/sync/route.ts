import { NextResponse } from "next/server";
import { demoSyncState } from "@/data/studio-demo";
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

  const { data: membership } = await supabase
    .from("studio_members")
    .select("studio_id,role,last_active_at,studios(name)")
    .eq("user_id", user.id)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();

  const studio = Array.isArray(membership?.studios)
    ? membership?.studios[0]
    : membership?.studios;

  return NextResponse.json({
    ok: true,
    value: {
      mode: "cloud",
      projectUrl: getSupabaseUrl(),
      userEmail: user.email ?? null,
      studioName: (studio as { name?: string } | null)?.name ?? null,
      studioId: membership?.studio_id ?? null,
      role: membership?.role ?? null,
      lastPullAt: new Date().toISOString(),
      lastPushAt: new Date().toISOString(),
      pendingChanges: 0,
      online: true,
      devices: demoSyncState.devices,
      conflicts: [],
      reason: null,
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
        message: "本地 SQLite 无需云端同步",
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

  // Touch last_active_at as a sync heartbeat
  await supabase
    .from("studio_members")
    .update({ last_active_at: new Date().toISOString() })
    .eq("user_id", user.id)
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

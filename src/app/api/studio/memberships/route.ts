import { NextResponse } from "next/server";
import { isStudioRole } from "@/lib/studio-access";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * 列出当前用户的全部有效工作室，供 /tablet 选择。
 * 不选取「当前」工作室，也不使用 limit 1。
 */
export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      ok: true,
      value: { memberships: [], mode: "local" as const },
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
    .from("studio_members")
    .select("studio_id, role, studios(name)")
    .eq("user_id", user.id)
    .eq("status", "active");
  if (error) {
    return NextResponse.json(
      { ok: false, error: { code: "QUERY_FAILED", message: error.message } },
      { status: 400 },
    );
  }

  const memberships = (data ?? []).flatMap((row) => {
    const studioId = String(row.studio_id ?? "");
    const role = String(row.role ?? "");
    if (!studioId || !isStudioRole(role)) return [];
    const studio = Array.isArray(row.studios) ? row.studios[0] : row.studios;
    const name =
      studio && typeof studio === "object" && "name" in studio
        ? String((studio as { name?: string }).name ?? "工作室")
        : "工作室";
    return [{ studioId, role, name }];
  });

  return NextResponse.json({
    ok: true,
    value: { memberships, mode: "cloud" as const },
  });
}

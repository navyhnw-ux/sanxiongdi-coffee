import { NextResponse } from "next/server";
import { parseActiveStudioId } from "@/lib/active-studio";
import {
  readStudioMembership,
  writeActiveStudioCookie,
} from "@/lib/active-studio-context";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * 显式创建工作室。对应 P-05 候选函数 create_studio。
 * 该 SQL 尚未在 Staging 验证，不得视为 P-05 完成。
 * 不改现有 Web 创建流程页面；测试可直接调用本接口。
 */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "LOCAL_ONLY", message: "离线预览不能创建云端工作室" },
      },
      { status: 409 },
    );
  }

  const body = (await request.json()) as { name?: string };
  const name = body.name?.trim() ?? "";
  if (!name) {
    return NextResponse.json(
      { ok: false, error: { code: "INVALID_INPUT", message: "请填写工作室名称" } },
      { status: 400 },
    );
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

  const { data, error } = await supabase.rpc("create_studio", { p_name: name });
  if (error) {
    return NextResponse.json(
      { ok: false, error: { code: "CREATE_FAILED", message: error.message } },
      { status: 400 },
    );
  }

  const studioId =
    data && typeof data === "object" && "studioId" in data
      ? parseActiveStudioId(String((data as { studioId: unknown }).studioId))
      : null;
  if (!studioId) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "CREATE_FAILED", message: "创建结果缺少工作室 id" },
      },
      { status: 400 },
    );
  }

  const membership = await readStudioMembership(supabase, user.id, studioId);
  if (!membership.ok || membership.role !== "owner") {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "FORBIDDEN",
          message: "工作室已返回，但未能确认你是该工作室的老板，因此不写入当前上下文",
        },
      },
      { status: 403 },
    );
  }

  await writeActiveStudioCookie(membership.studioId);
  return NextResponse.json({
    ok: true,
    value: { studioId: membership.studioId, role: membership.role },
  });
}

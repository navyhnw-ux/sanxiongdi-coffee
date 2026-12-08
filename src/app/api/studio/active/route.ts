import { isSameOriginMutation } from "@/lib/same-origin";
import { NextResponse } from "next/server";
import { parseActiveStudioId } from "@/lib/active-studio";
import {
  readStudioMembership,
  resolveActiveMembership,
  writeActiveStudioCookie,
} from "@/lib/active-studio-context";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "NO_ACTIVE_STUDIO", message: "离线预览没有云端工作室上下文" },
      },
      { status: 409 },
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

  const active = await resolveActiveMembership(supabase, user.id);
  if (!active.ok) {
    return NextResponse.json(
      { ok: false, error: { code: active.code, message: active.message } },
      { status: active.httpStatus },
    );
  }

  return NextResponse.json({
    ok: true,
    value: { studioId: active.studioId, role: active.role },
  });
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ ok: false, error: { code: "FORBIDDEN", message: "请求来源无效。" } }, { status: 403 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: "NO_ACTIVE_STUDIO", message: "离线预览不能切换云端工作室" },
      },
      { status: 409 },
    );
  }

  const body = (await request.json()) as { studioId?: string; role?: string };
  const studioId = parseActiveStudioId(body.studioId);
  if (!studioId) {
    return NextResponse.json(
      { ok: false, error: { code: "INVALID_INPUT", message: "工作室 id 无效" } },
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

  const membership = await readStudioMembership(supabase, user.id, studioId);
  if (!membership.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: membership.code === "QUERY_FAILED" ? "QUERY_FAILED" : "FORBIDDEN",
          message:
            membership.code === "QUERY_FAILED"
              ? membership.message
              : "你不是该工作室的有效成员",
        },
      },
      { status: membership.httpStatus === 400 ? 400 : 403 },
    );
  }

  await writeActiveStudioCookie(membership.studioId);
  return NextResponse.json({
    ok: true,
    value: { studioId: membership.studioId, role: membership.role },
  });
}

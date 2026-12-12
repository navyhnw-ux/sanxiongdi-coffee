import { isSameOriginMutation } from "@/lib/same-origin";
import { parseActiveStudioId } from "@/lib/active-studio";
import { readStudioMembership, writeActiveStudioCookie } from "@/lib/active-studio-context";
import { jsonError, jsonOk } from "@/lib/api";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { verifiedActiveStudio, verifiedStudioUser } from "@/lib/studio-auth-v3";
import type { StudioRole } from "@/lib/studio-roles";

function workspace(studioId: string, role: StudioRole) {
  const response = jsonOk({ studioId, role });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function GET() {
  if (process.env.NODE_ENV !== "production" && !isSupabaseConfigured()) {
    return jsonError("NO_ACTIVE_STUDIO", "离线预览没有云端工作室上下文", 409);
  }
  const context = await verifiedActiveStudio();
  if (!context.ok) return context.response;
  return workspace(context.active.studioId, context.active.role);
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("FORBIDDEN", "请求来源无效。", 403);
  if (process.env.NODE_ENV !== "production" && !isSupabaseConfigured()) {
    return jsonError("NO_ACTIVE_STUDIO", "离线预览不能切换云端工作室", 409);
  }
  const body = await request.json().catch(() => null);
  const studioId = typeof body?.studioId === "string" ? parseActiveStudioId(body.studioId) : null;
  if (!studioId) return jsonError("INVALID_INPUT", "工作室 id 无效。");

  const context = await verifiedStudioUser();
  if (!context.ok) return context.response;
  const membership = await readStudioMembership(context.supabase, context.user.id, studioId);
  if (!membership.ok) {
    return membership.code === "QUERY_FAILED"
      ? jsonError("QUERY_FAILED", "暂时无法读取工作室，请重试。", 503)
      : jsonError("FORBIDDEN", "你不是该工作室的有效成员。", 403);
  }
  await writeActiveStudioCookie(membership.studioId);
  return workspace(membership.studioId, membership.role);
}

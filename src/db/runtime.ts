import type { DatabaseSync } from "node:sqlite";
import { getDb, openCloudScratchDatabase } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";
import { jsonError } from "@/lib/api";
import {
  assertNoServiceRoleInEnv,
  isSupabaseConfigured,
} from "@/lib/supabase/env";
import {
  createServerSupabaseClient,
  getAuthUser,
} from "@/lib/supabase/server";
import { pullStudioData, pushStudioData } from "@/db/cloud-bridge";
import {
  isStudioRole,
  pickDataOwnerId,
  shouldPushAfterRequest,
  type StudioAccess,
  type StudioMemberRow,
} from "@/lib/studio-access";
import type { StudioRole } from "@/lib/studio-roles";
import type { SupabaseClient } from "@supabase/supabase-js";

export class UnauthorizedError extends Error {
  constructor(message = "未登录") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  constructor(message = "无权限") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export function isUnauthorized(error: unknown): error is UnauthorizedError {
  return error instanceof UnauthorizedError;
}

export function isForbidden(error: unknown): error is ForbiddenError {
  return error instanceof ForbiddenError;
}

export type StudioDbOptions = {
  /** 写路径才 push；读路径默认 false，避免整库写回 */
  write?: boolean;
};

async function resolveStudioAccess(
  supabase: SupabaseClient,
  userId: string,
): Promise<StudioAccess> {
  const { data: membership, error } = await supabase
    .from("studio_members")
    .select("studio_id,role,studios(created_by)")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`读取工作室成员失败: ${error.message}`);
  }
  if (!membership?.studio_id) {
    throw new ForbiddenError("未加入任何工作室，请先接受邀请或创建工作室");
  }

  const roleRaw = String(membership.role ?? "");
  if (!isStudioRole(roleRaw)) {
    throw new ForbiddenError("成员角色无效");
  }
  const role: StudioRole = roleRaw;

  const studio = Array.isArray(membership.studios)
    ? membership.studios[0]
    : membership.studios;
  const createdBy =
    studio && typeof studio === "object" && "created_by" in studio
      ? String((studio as { created_by?: string }).created_by ?? "")
      : "";

  const { data: members } = await supabase
    .from("studio_members")
    .select("user_id,role,status")
    .eq("studio_id", membership.studio_id);

  const dataOwnerId = pickDataOwnerId(
    (members ?? []) as StudioMemberRow[],
    createdBy || null,
  );

  return {
    userId,
    studioId: membership.studio_id,
    role,
    dataOwnerId,
  };
}

/**
 * 统一数据入口：
 * - 无 Supabase 凭据 → 本地 SQLite + LOCAL_OWNER_ID（CI / 离线预览）
 * - 有凭据 → 要求登录；按 studio_id 拉取云端快照到内存 SQLite → 执行业务
 * - 仅 write=true 且角色可写时才写回云端（JWT + RLS）
 */
export async function withStudioDb<T>(
  fn: (db: DatabaseSync, ownerId: string) => T | Promise<T>,
  options: StudioDbOptions = {},
): Promise<T> {
  const write = options.write ?? false;

  if (!isSupabaseConfigured()) {
    return await fn(getDb(), LOCAL_OWNER_ID);
  }

  assertNoServiceRoleInEnv();
  const user = await getAuthUser();
  if (!user) {
    throw new UnauthorizedError("请先登录后再访问业务数据");
  }

  const supabase = await createServerSupabaseClient();
  const access = await resolveStudioAccess(supabase, user.id);

  if (write && !shouldPushAfterRequest({ write: true, role: access.role })) {
    throw new ForbiddenError("当前角色为只读，无法改写业务数据");
  }

  const db = openCloudScratchDatabase(user.id);
  await pullStudioData(
    supabase,
    db,
    access.studioId,
    user.id,
    access.dataOwnerId,
  );

  try {
    const result = await fn(db, access.dataOwnerId);
    if (shouldPushAfterRequest({ write, role: access.role })) {
      await pushStudioData(
        supabase,
        db,
        access.studioId,
        access.dataOwnerId,
      );
    }
    return result;
  } catch (error) {
    // 业务失败不写回，避免半成品污染云端
    throw error;
  }
}

/** API Route 包装：写路径（默认 push）；未登录 401；只读角色写操作 403 */
export async function studioApi(
  handler: (
    db: DatabaseSync,
    ownerId: string,
  ) => Response | Promise<Response>,
  options: StudioDbOptions = { write: true },
): Promise<Response> {
  try {
    return await withStudioDb(handler, { write: options.write ?? true });
  } catch (error) {
    if (isUnauthorized(error)) {
      return jsonError("UNAUTHENTICATED", error.message, 401);
    }
    if (isForbidden(error)) {
      return jsonError("FORBIDDEN", error.message, 403);
    }
    throw error;
  }
}

/** 读路径：只 pull 不 push */
export async function studioApiRead(
  handler: (
    db: DatabaseSync,
    ownerId: string,
  ) => Response | Promise<Response>,
): Promise<Response> {
  return studioApi(handler, { write: false });
}

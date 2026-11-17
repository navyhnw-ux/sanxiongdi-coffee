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
import { pullOwnerData, pushOwnerData } from "@/db/cloud-bridge";

export class UnauthorizedError extends Error {
  constructor(message = "未登录") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export function isUnauthorized(error: unknown): error is UnauthorizedError {
  return error instanceof UnauthorizedError;
}

/** 新写入入口在没有可信身份时拒绝。抛出后不把本次请求写回云端。 */
export class WriteForbiddenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WriteForbiddenError";
  }
}

export function isWriteForbidden(error: unknown): error is WriteForbiddenError {
  return error instanceof WriteForbiddenError;
}

/**
 * 统一数据入口：
 * - 无 Supabase 凭据 → 本地 SQLite + LOCAL_OWNER_ID（CI / 离线预览）
 * - 有凭据 → 要求登录；拉取云端快照到内存 SQLite → 执行业务 → 写回云端（JWT + RLS）
 */
export async function withStudioDb<T>(
  fn: (db: DatabaseSync, ownerId: string) => T | Promise<T>,
): Promise<T> {
  if (!isSupabaseConfigured()) {
    return await fn(getDb(), LOCAL_OWNER_ID);
  }

  assertNoServiceRoleInEnv();
  const user = await getAuthUser();
  if (!user) {
    throw new UnauthorizedError("请先登录后再访问业务数据");
  }

  const supabase = await createServerSupabaseClient();
  const db = openCloudScratchDatabase(user.id);
  await pullOwnerData(supabase, db, user.id);

  try {
    const result = await fn(db, user.id);
    await pushOwnerData(supabase, db, user.id);
    return result;
  } catch (error) {
    // 业务失败不写回，避免半成品污染云端
    throw error;
  }
}

/** API Route 包装：未登录返回 401 中文错误 */
export async function studioApi(
  handler: (
    db: DatabaseSync,
    ownerId: string,
  ) => Response | Promise<Response>,
): Promise<Response> {
  try {
    return await withStudioDb(handler);
  } catch (error) {
    if (isUnauthorized(error)) {
      return jsonError("UNAUTHENTICATED", error.message, 401);
    }
    if (isWriteForbidden(error)) {
      return jsonError("FORBIDDEN", error.message, 403);
    }
    throw error;
  }
}

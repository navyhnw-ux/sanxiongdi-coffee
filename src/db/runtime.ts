import { headers } from "next/headers";
import { assertStudioCapability, StudioMembershipError } from "@/lib/studio-membership";
import type { DatabaseSync } from "node:sqlite";
import { getDb, openCloudScratchDatabase } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";
import { jsonError, jsonResult } from "@/lib/api";
import {
  assertNoServiceRoleInEnv,
  isSupabaseConfigured,
  productionRequiresAuth,
} from "@/lib/supabase/env";
import {
  createServerSupabaseClient,
  getAuthUser,
} from "@/lib/supabase/server";
import { captureStudioSnapshot, pullStudioData, pushStudioData } from "@/db/cloud-bridge";
import { resolveActiveMembership } from "@/lib/active-studio-context";
import {
  pickDataOwnerId,
  shouldPushAfterRequest,
  type StudioAccess,
  type StudioMemberRow,
} from "@/lib/studio-access";
import {
  canReadRecipeDetails,
  type StudioRole,
} from "@/lib/studio-roles";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  shouldUsePostgresRpc,
  type InventoryRpcOp,
} from "@/domain/inventory-rpc";
import { invokeInventoryRpc } from "@/lib/inventory-rpc-client";
import type { Result } from "@/domain/result";

export class UnauthorizedError extends Error {
  constructor(message = "未登录") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class StudioContextQueryError extends Error {}

class AuthUnavailableError extends Error {}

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

/**
 * 新写入入口在没有可信身份时拒绝（UI V2 P0 取消入口 fail-closed）。
 * 继承 ForbiddenError，因此所有 studioApi / studioLedgerWrite 包装统一返回 403，
 * 抛出后不把本次请求写回云端。
 */
export class WriteForbiddenError extends ForbiddenError {
  constructor(message: string) {
    super(message);
    this.name = "WriteForbiddenError";
  }
}

export function isWriteForbidden(error: unknown): error is WriteForbiddenError {
  return error instanceof WriteForbiddenError;
}

export type StudioDbOptions = {
  /** 写路径才 push；读路径默认 false，避免整库写回 */
  write?: boolean;
  /** 配方明细读取：viewer 拒绝（与 RLS 一致） */
  requireRecipeRead?: boolean;
  readScope?: "greenInventory";
};

async function resolveStudioAccess(
  supabase: SupabaseClient,
  userId: string,
): Promise<StudioAccess> {
  const active = await resolveActiveMembership(supabase, userId);
  if (!active.ok) {
    if (active.code === "QUERY_FAILED") {
      throw new StudioContextQueryError(`读取工作室成员失败: ${active.message}`);
    }
    throw new ForbiddenError(active.message);
  }

  const expectedStudioId = (await headers()).get("x-expected-studio-id");
  if (expectedStudioId !== null && expectedStudioId !== active.studioId) {
    throw new ForbiddenError("工作室已切换，请回到原工作室后重试。");
  }

  let dataOwnerId = active.dataOwnerId;
  if (!dataOwnerId) {
    const { data: members, error } = await supabase
      .from("studio_members")
      .select("user_id,role,status")
      .eq("studio_id", active.studioId);
    if (error) {
      throw new StudioContextQueryError(`读取工作室成员失败: ${error.message}`);
    }
    dataOwnerId = pickDataOwnerId((members ?? []) as StudioMemberRow[], active.createdBy);
  }

  return {
    userId,
    studioId: active.studioId,
    role: active.role,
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
  const requireRecipeRead = options.requireRecipeRead ?? false;
  const scope = write ? undefined : options.readScope;
  const started = performance.now();

  if (!isSupabaseConfigured()) {
    if (productionRequiresAuth()) throw new AuthUnavailableError("认证服务尚未配置。");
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
  if (requireRecipeRead && !canReadRecipeDetails(access.role)) {
    throw new ForbiddenError("只读角色不可查看配方明细");
  }

  if (write) await assertStudioCapability(supabase, access.studioId, "coreWrite");

  const authorized = performance.now();
  const db = openCloudScratchDatabase(user.id);
  try {
    const initialized = performance.now();
    await pullStudioData(supabase, db, access.studioId, user.id, access.dataOwnerId, scope);
    const loaded = performance.now();
    const before = write ? captureStudioSnapshot(db) : undefined;
    const result = await fn(db, access.dataOwnerId);
    if (scope && process.env.VERCEL_ENV === "preview") {
      const phases = {
        authMs: Math.round(authorized - started),
        sqliteMs: Math.round(initialized - authorized),
        loadMs: Math.round(loaded - initialized),
        handlerMs: Math.round(performance.now() - loaded),
      };
      console.info(JSON.stringify({ event: "inventory.read", surface: result instanceof Response ? "api" : "ssr", ...phases }));
    }
    if (before && shouldPushAfterRequest({ write, role: access.role }) &&
        (!(result instanceof Response) || result.ok)) {
      await pushStudioData(supabase, db, access.studioId, access.dataOwnerId, before);
    }
    return result;
  } finally {
    db.close();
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
    return await withStudioDb(handler, { ...options, write: options.write ?? true });
  } catch (error) {
    if (error instanceof AuthUnavailableError) return jsonError("AUTH_UNAVAILABLE", error.message, 503);
    if (error instanceof StudioMembershipError) {
      return jsonError(error.code, error.message, error.code === "MEMBERSHIP_UNAVAILABLE" ? 503 : 403);
    }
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
  options: Omit<StudioDbOptions, "write"> = {},
): Promise<Response> {
  return studioApi(handler, { write: false, ...options });
}

/** 配方明细读路径：viewer → 403 */
export async function studioApiRecipeRead(
  handler: (
    db: DatabaseSync,
    ownerId: string,
  ) => Response | Promise<Response>,
): Promise<Response> {
  return studioApiRead(handler, { requireRecipeRead: true });
}

/**
 * 库存关键写路径：
 * - 云端（有凭据）→ Postgres RPC 为唯一裁决者（不经 SQLite push）
 * - 本地 → 既有 SQLite 事务服务
 */
export async function studioLedgerWrite(
  op: InventoryRpcOp,
  buildPayload: (access: {
    studioId: string;
    dataOwnerId: string;
    role: StudioRole;
  }) => Record<string, unknown>,
  local: (
    db: DatabaseSync,
    ownerId: string,
  ) => Result<unknown> | Promise<Result<unknown>>,
  successStatus = 200,
): Promise<Response> {
  try {
    if (!shouldUsePostgresRpc({ supabaseConfigured: isSupabaseConfigured() })) {
      return studioApi(async (db, ownerId) => {
        return jsonResult(await local(db, ownerId), successStatus);
      });
    }

    assertNoServiceRoleInEnv();
    const user = await getAuthUser();
    if (!user) {
      return jsonError("UNAUTHENTICATED", "请先登录后再访问业务数据", 401);
    }
    const supabase = await createServerSupabaseClient();
    const access = await resolveStudioAccess(supabase, user.id);
    const sales = access.role === "sales" &&
      ["create_order_draft", "counter_confirm", "counter_reserve", "counter_ship"].includes(op);
    if (!sales && !shouldPushAfterRequest({ write: true, role: access.role })) {
      return jsonError("FORBIDDEN", "当前角色为只读，无法改写业务数据", 403);
    }
    await assertStudioCapability(supabase, access.studioId, sales ? "counter" : "coreWrite");
    const payload = {
      ownerId: access.dataOwnerId,
      ...buildPayload({
        studioId: access.studioId,
        dataOwnerId: access.dataOwnerId,
        role: access.role,
      }),
    };
    const result = await invokeInventoryRpc(
      supabase,
      access.studioId,
      op,
      payload,
    );
    if (!result.ok && result.error.code === "ENTITLEMENT_REQUIRED") {
      return jsonError(result.error.code, result.error.message, 403);
    }
    return jsonResult(result, successStatus);
  } catch (error) {
    if (error instanceof StudioMembershipError) {
      return jsonError(error.code, error.message, error.code === "MEMBERSHIP_UNAVAILABLE" ? 503 : 403);
    }
    if (isUnauthorized(error)) {
      return jsonError("UNAUTHENTICATED", error.message, 401);
    }
    if (isForbidden(error)) {
      return jsonError("FORBIDDEN", error.message, 403);
    }
    throw error;
  }
}

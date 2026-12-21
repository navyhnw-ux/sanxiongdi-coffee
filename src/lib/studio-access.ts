import type { StudioRole } from "@/lib/studio-roles";
import { canWriteBusiness } from "@/lib/studio-roles";

export type StudioMemberRow = {
  user_id: string;
  role: string;
  status: string;
};

export type StudioAccess = {
  userId: string;
  studioId: string;
  role: StudioRole;
  /** 本地服务仍按 owner_id 过滤；取工作室老板 user_id */
  dataOwnerId: string;
};

const ROLES: StudioRole[] = ["owner", "manager", "roaster", "sales", "viewer"];

export function isStudioRole(value: string): value is StudioRole {
  return (ROLES as string[]).includes(value);
}

/**
 * 从成员列表解析本地业务 isolation 用的 dataOwnerId。
 * 优先 active owner；否则回退 studios.created_by。
 */
export function pickDataOwnerId(
  members: StudioMemberRow[],
  studioCreatedBy: string | null | undefined,
): string {
  const owner = members.find(
    (m) => m.role === "owner" && m.status === "active",
  );
  if (owner?.user_id) return owner.user_id;
  if (studioCreatedBy) return studioCreatedBy;
  throw new Error("工作室缺少老板成员，无法确定数据归属");
}

/** 读路径不得整库 push；仅显式 write 且角色可写时才 push。 */
export function shouldPushAfterRequest(options: {
  write: boolean;
  role: StudioRole | null | undefined;
}): boolean {
  if (!options.write) return false;
  return canWriteBusiness(options.role);
}

/** 给待 upsert 的业务行盖上 studio_id（profiles 等无此列的表勿调用）。 */
export function stampStudioIdOnRows(
  rows: Record<string, unknown>[],
  studioId: string,
): Record<string, unknown>[] {
  return rows.map((row) => ({ ...row, studio_id: studioId }));
}

/** 只保留 SQLite 表已有列，避免云端 studio_id 等列把本地 INSERT 打崩。 */
export function pickExistingColumns(
  row: Record<string, unknown>,
  existingColumns: ReadonlySet<string>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (existingColumns.has(key)) out[key] = value;
  }
  return out;
}

export function assertCanWriteBusiness(role: StudioRole | null | undefined): void {
  if (!canWriteBusiness(role)) {
    throw new Error("FORBIDDEN_READONLY");
  }
}

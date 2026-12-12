import { isStudioRole } from "@/lib/studio-access";
import { INVITEABLE_ROLES, type StudioRole } from "@/lib/studio-roles";

/**
 * 应用侧对 Staging H1 成员/邀请约束的响应整形。
 * 数据库触发器与 RPC 仍是越权裁决者；这里避免 0 行更新被说成成功，
 * 并原样带回 accept_studio_invite 返回的实际角色。
 * 不计算库存、不新增 staff、不代替租户解析。
 */

export type MemberGuardCode =
  | "INVALID_INPUT"
  | "FORBIDDEN"
  | "OWNER_REQUIRED"
  | "OWNER_TRANSFER_REQUIRED"
  | "NOT_FOUND"
  | "UPDATE_REJECTED";

export type MemberGuardDenial = {
  ok: false;
  httpStatus: 400 | 403 | 404;
  code: MemberGuardCode;
  message: string;
};

export type ParsedMemberPatch = {
  ok: true;
  memberId: string;
  role?: StudioRole;
  status?: "active" | "removed" | "suspended";
};

export function memberErrorBody(decision: MemberGuardDenial) {
  return {
    ok: false as const,
    error: { code: decision.code, message: decision.message },
  };
}

export function parseMemberPatchBody(body: {
  memberId?: string;
  role?: string;
  status?: string;
}): ParsedMemberPatch | MemberGuardDenial {
  const memberId = typeof body.memberId === "string" ? body.memberId.trim() : "";
  if (!memberId) {
    return {
      ok: false,
      httpStatus: 400,
      code: "INVALID_INPUT",
      message: "缺少成员 id",
    };
  }
  if (body.role !== undefined && !isStudioRole(body.role)) {
    return {
      ok: false,
      httpStatus: 400,
      code: "INVALID_INPUT",
      message: "角色无效",
    };
  }
  if (
    body.status !== undefined &&
    body.status !== "active" &&
    body.status !== "removed" &&
    body.status !== "suspended"
  ) {
    return {
      ok: false,
      httpStatus: 400,
      code: "INVALID_INPUT",
      message: "状态无效",
    };
  }
  if (body.role === undefined && body.status === undefined) {
    return {
      ok: false,
      httpStatus: 400,
      code: "INVALID_INPUT",
      message: "没有要更新的角色或状态",
    };
  }
  return {
    ok: true,
    memberId,
    role: body.role && isStudioRole(body.role) ? body.role : undefined,
    status:
      body.status === "active" || body.status === "removed" || body.status === "suspended"
        ? body.status
        : undefined,
  };
}

/**
 * 与 Staging h1_guard_membership 对齐的应用层预检。
 * actorRole 必须是目标成员所属工作室的 active 角色，不能用别的工作室成员顶替。
 * 最后一名 OWNER 和成员额度由数据库强制执行。
 */
export function decideMemberMutation(input: {
  actorRole: string | null | undefined;
  targetRole: string;
  nextRole?: string;
  nextStatus?: string;
}): { ok: true } | MemberGuardDenial {
  if (input.actorRole !== "owner" && input.actorRole !== "manager") {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      message: "权限不足：需要该工作室的老板或管理",
    };
  }
  const grantingOwner = input.nextRole === "owner";
  const touchingOwnerRow = input.targetRole === "owner";
  if (input.actorRole !== "owner" && (grantingOwner || touchingOwnerRow)) {
    return {
      ok: false,
      httpStatus: 403,
      code: "OWNER_REQUIRED",
      message: "只有老板可以变更老板成员或授予老板角色",
    };
  }
  if (input.actorRole === "manager" && (input.targetRole === "manager" || input.nextRole === "manager")) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      message: "管理只能调整烘豆师和只读成员。",
    };
  }
  if (grantingOwner && !touchingOwnerRow) {
    return {
      ok: false,
      httpStatus: 403,
      code: "OWNER_TRANSFER_REQUIRED",
      message: "请使用工作室所有权转移。",
    };
  }
  return { ok: true };
}

export function decideInviteRevoke(
  actorRole: string | null | undefined,
): { ok: true } | MemberGuardDenial {
  if (actorRole !== "owner" && actorRole !== "manager") {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      message: "权限不足：只有老板或管理可以撤销邀请",
    };
  }
  return { ok: true };
}

export function decideInviteCreate(input: {
  actorRole: string | null | undefined;
  role: string;
}): { ok: true } | MemberGuardDenial {
  if (!isStudioRole(input.role) || !INVITEABLE_ROLES.includes(input.role)) {
    return {
      ok: false,
      httpStatus: 400,
      code: "INVALID_INPUT",
      message: "角色不可邀请",
    };
  }
  if (input.actorRole !== "owner" && input.actorRole !== "manager") {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      message: "权限不足：需要管理或老板",
    };
  }
  if (input.actorRole === "manager" && input.role === "manager") {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      message: "只有老板可以邀请管理。",
    };
  }
  return { ok: true };
}

/** 只读取 RPC 实际保留的角色。调用方不得另传邀请单角色来覆盖。 */
export function readRetainedAcceptRole(rpcData: unknown): StudioRole | null {
  if (!rpcData || typeof rpcData !== "object" || !("role" in rpcData)) {
    return null;
  }
  const role = (rpcData as { role: unknown }).role;
  return typeof role === "string" && isStudioRole(role) ? role : null;
}

export function mapMemberWriteError(message: string): MemberGuardDenial {
  const raw = message.toUpperCase();
  if (raw.includes("LAST_OWNER")) {
    return { ok: false, httpStatus: 403, code: "OWNER_REQUIRED", message: "至少须保留一位有效 Owner。" };
  }
  if (raw.includes("OWNER_TRANSFER_REQUIRED")) {
    return { ok: false, httpStatus: 403, code: "OWNER_TRANSFER_REQUIRED", message: "请使用工作室所有权转移。" };
  }
  if (raw.includes("OWNER_REQUIRED")) {
    return {
      ok: false,
      httpStatus: 403,
      code: "OWNER_REQUIRED",
      message: "只有老板可以变更老板成员或授予老板角色",
    };
  }
  if (raw.includes("MEMBERSHIP_BINDING_IMMUTABLE")) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      message: "不能改写成员所属工作室或用户绑定",
    };
  }
  if (raw.includes("INVITE_BINDING_IMMUTABLE") || raw.includes("INVITER_MISMATCH")) {
    return {
      ok: false,
      httpStatus: 403,
      code: "FORBIDDEN",
      message: "不能改写邀请的邮箱、令牌、角色或工作室绑定",
    };
  }
  if (raw.includes("ROLE_CHECK")) {
    return {
      ok: false,
      httpStatus: 400,
      code: "INVALID_INPUT",
      message: "角色不在允许范围内",
    };
  }
  return {
    ok: false,
    httpStatus: 403,
    code: "FORBIDDEN",
    message: "权限不足",
  };
}

export function rejectUnappliedUpdate(): MemberGuardDenial {
  return {
    ok: false,
    httpStatus: 403,
    code: "UPDATE_REJECTED",
    message: "未能更新：没有写权限，或记录不存在",
  };
}

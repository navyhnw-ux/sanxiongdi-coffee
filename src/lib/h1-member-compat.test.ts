import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  decideInviteCreate,
  decideInviteRevoke,
  decideMemberMutation,
  parseMemberPatchBody,
  readRetainedAcceptRole,
} from "./h1-member-compat";

describe("H1 成员兼容纯函数（无数据库、无 HTTP）", () => {
  it("manager 不能授予 owner，也不能改 owner 行", () => {
    const grant = decideMemberMutation({
      actorRole: "manager",
      targetRole: "roaster",
      nextRole: "owner",
    });
    const demote = decideMemberMutation({
      actorRole: "manager",
      targetRole: "owner",
      nextRole: "viewer",
    });
    const remove = decideMemberMutation({
      actorRole: "manager",
      targetRole: "owner",
      nextStatus: "removed",
    });
    expect(grant.ok).toBe(false);
    expect(demote.ok).toBe(false);
    expect(remove.ok).toBe(false);
    if (!grant.ok && !demote.ok && !remove.ok) {
      expect(grant.code).toBe("OWNER_REQUIRED");
      expect(demote.code).toBe("OWNER_REQUIRED");
      expect(remove.code).toBe("OWNER_REQUIRED");
    }
  });

  it("manager 可以调整非 owner；owner 可以调整 owner 行", () => {
    expect(
      decideMemberMutation({
        actorRole: "manager",
        targetRole: "viewer",
        nextRole: "roaster",
      }).ok,
    ).toBe(true);
    expect(
      decideMemberMutation({
        actorRole: "owner",
        targetRole: "owner",
        nextRole: "manager",
      }).ok,
    ).toBe(true);
  });

  it("工作室 owner 只能通过所有权转移操作授予 owner", () => {
    expect(decideMemberMutation({ actorRole: "owner", targetRole: "manager", nextRole: "owner" }))
      .toMatchObject({ ok: false, code: "OWNER_TRANSFER_REQUIRED" });
  });

  it("viewer、roaster、空成员和 staff 都不能改成员", () => {
    for (const actorRole of ["viewer", "roaster", null, "staff"]) {
      const decision = decideMemberMutation({
        actorRole,
        targetRole: "viewer",
        nextRole: "roaster",
      });
      expect(decision.ok).toBe(false);
      if (!decision.ok) expect(decision.code).toBe("FORBIDDEN");
    }
  });

  it("staff 不是可写角色，解析成员补丁时拒绝", () => {
    const parsed = parseMemberPatchBody({
      memberId: "m1",
      role: "staff",
    });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.message).toBe("角色无效");
  });

  it("撤销与创建邀请只允许 owner/manager，且不能邀请 owner 或 staff", () => {
    expect(decideInviteRevoke("manager").ok).toBe(true);
    expect(decideInviteRevoke("viewer").ok).toBe(false);
    expect(decideInviteRevoke(null).ok).toBe(false);
    expect(
      decideInviteCreate({ actorRole: "manager", role: "roaster" }).ok,
    ).toBe(true);
    const ownerInvite = decideInviteCreate({
      actorRole: "manager",
      role: "owner",
    });
    const staffInvite = decideInviteCreate({
      actorRole: "owner",
      role: "staff",
    });
    expect(ownerInvite.ok).toBe(false);
    expect(staffInvite.ok).toBe(false);
  });

  it("接受邀请只回读 RPC 角色，不把邀请单角色写回来", () => {
    expect(
      readRetainedAcceptRole({
        ok: true,
        studioId: "studio-a",
        role: "owner",
      }),
    ).toBe("owner");
    expect(readRetainedAcceptRole({ role: "viewer" })).toBe("viewer");
    expect(readRetainedAcceptRole({ role: "staff" })).toBeNull();
    expect(readRetainedAcceptRole({ studioId: "studio-a" })).toBeNull();
    expect(readRetainedAcceptRole(null)).toBeNull();
  });
});

describe("H1 路由与仓库 SQL 的静态边界（不连接数据库）", () => {
  const members = readFileSync(
    resolve(process.cwd(), "src/app/api/studio/members/route.ts"),
    "utf8",
  );
  const accept = readFileSync(
    resolve(process.cwd(), "src/app/api/studio/invites/accept/route.ts"),
    "utf8",
  );
  const invites = readFileSync(
    resolve(process.cwd(), "src/app/api/studio/invites/route.ts"),
    "utf8",
  );
  const migration = readFileSync(
    resolve(
      process.cwd(),
      "supabase/migrations/20261116_r82_accept_studio_invite.sql",
    ),
    "utf8",
  );

  it("成员与邀请路由使用用户会话，并检查受影响行", () => {
    const auth = readFileSync(resolve(process.cwd(), "src/lib/studio-auth-v3.ts"), "utf8");
    for (const source of [members, accept, invites, auth]) {
      expect(source).not.toMatch(/service_role|createServiceRole|supabaseAdmin/);

    }
    expect(members).toMatch(/decideMemberMutation/);
    expect(members).toMatch(/rejectUnappliedUpdate/);
    expect(auth).toMatch(/createServerSupabaseClient/);
    expect(auth).toMatch(/resolveActiveMembership/);
    expect(auth).toMatch(/email_confirmed_at/);
    expect(members).toMatch(/verifiedActiveStudio/);
    expect(accept).toMatch(/verifiedStudioUser/);
    expect(invites).toMatch(/verifiedActiveStudio/);
    expect(members.split("export async function GET")[1]?.split("export async function PATCH")[0] ?? "").not.toMatch(
      /\.limit\(1\)/,
    );
    expect(accept).toMatch(/readRetainedAcceptRole/);
    expect(invites).toMatch(/revoke_studio_invite_v3/);
    expect(invites).toMatch(/create_studio_invite_v3/);
    expect(invites).toMatch(/rotate_studio_invite_v3/);
    expect(invites).not.toMatch(/\.insert\(|\.update\(/);
  });

  it("仓库 migration 仍是旧邀请函数，本补丁不把它改成 Staging 演练脚本", () => {
    expect(migration).toMatch(/set role = excluded\.role/);
    expect(migration).toMatch(/if v_invite\.email is not null/);
    expect(migration).not.toMatch(/h1_guard_membership/);
  });
});

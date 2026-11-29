import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isStudioRole } from "@/lib/studio-access";

/**
 * ADR-007 多 Workspace 规则的应用侧锁定。
 * 不连接数据库，不改触发器，不新增 migration。
 * 产品代码若仍用「第一条成员」或注册时建空工作室，这里只跳过对应断言，不借测试去改行为。
 */

type WorkspaceRole = "owner" | "manager" | "roaster" | "viewer";

type WorkspaceMembership = {
  userId: string;
  studioId: string;
  role: WorkspaceRole;
  status: "active" | "invited" | "removed";
};

/** 规格：角色只来自目标 Workspace 的一条 active studio_members，不看行序。 */
function activeRoleInWorkspace(
  memberships: readonly WorkspaceMembership[],
  userId: string,
  studioId: string,
): WorkspaceRole | null {
  const matched = memberships.filter(
    (row) =>
      row.userId === userId &&
      row.studioId === studioId &&
      row.status === "active",
  );
  if (matched.length !== 1) return null;
  return matched[0]?.role ?? null;
}

/** 规格：接受邀请只加入邀请点名的 Workspace，不复制其他 Workspace 的角色，也不另建工作室。 */
function acceptInvitedWorkspace(
  memberships: readonly WorkspaceMembership[],
  invite: { userId: string; studioId: string; role: WorkspaceRole },
): WorkspaceMembership[] {
  const next = memberships.map((row) => ({ ...row }));
  const index = next.findIndex(
    (row) => row.userId === invite.userId && row.studioId === invite.studioId,
  );
  const joined: WorkspaceMembership = {
    userId: invite.userId,
    studioId: invite.studioId,
    role: invite.role,
    status: "active",
  };
  if (index >= 0) next[index] = joined;
  else next.push(joined);
  return next;
}

function readRepo(relativePath: string) {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

function sliceBetween(source: string, start: string, end: string) {
  const from = source.indexOf(start);
  expect(from).toBeGreaterThanOrEqual(0);
  const to = source.indexOf(end, from + start.length);
  expect(to).toBeGreaterThan(from);
  return source.slice(from, to);
}

function listAppSources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listAppSources(full));
      continue;
    }
    if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.ts")) {
      out.push(full);
    }
  }
  return out;
}

const studiosMigration = readRepo(
  "supabase/migrations/20261115_studios_members.sql",
);
const acceptMigration = readRepo(
  "supabase/migrations/20261116_r82_accept_studio_invite.sql",
);

describe("ADR-007 成员角色按 Workspace 隔离（纯规格，无数据库）", () => {
  const user = "user-1";
  const memberships: WorkspaceMembership[] = [
    { userId: user, studioId: "studio-a", role: "owner", status: "active" },
    { userId: user, studioId: "studio-b", role: "roaster", status: "active" },
  ];

  it("同一账号在两个工作室可以有不同角色，且不取第一条成员", () => {
    expect(activeRoleInWorkspace(memberships, user, "studio-a")).toBe("owner");
    expect(activeRoleInWorkspace(memberships, user, "studio-b")).toBe(
      "roaster",
    );
    expect(
      activeRoleInWorkspace([...memberships].reverse(), user, "studio-b"),
    ).toBe("roaster");
  });

  it("没有目标工作室的 active 成员行时，不推断出角色或工作室", () => {
    expect(activeRoleInWorkspace([], user, "studio-a")).toBeNull();
    expect(
      activeRoleInWorkspace(
        [
          {
            userId: user,
            studioId: "studio-a",
            role: "owner",
            status: "removed",
          },
        ],
        user,
        "studio-a",
      ),
    ).toBeNull();
  });

  it("接受邀请只加入受邀工作室，另一个工作室的角色保持原样", () => {
    const after = acceptInvitedWorkspace(
      [memberships[0]!],
      { userId: user, studioId: "studio-b", role: "viewer" },
    );
    expect(after.map((row) => row.studioId).sort()).toEqual([
      "studio-a",
      "studio-b",
    ]);
    expect(activeRoleInWorkspace(after, user, "studio-a")).toBe("owner");
    expect(activeRoleInWorkspace(after, user, "studio-b")).toBe("viewer");
  });

  it("staff 不是工作室角色", () => {
    expect(isStudioRole("staff")).toBe(false);
    expect(isStudioRole("owner")).toBe(true);
  });
});

describe("ADR-007 已有仓库定义（只读 SQL 与源码，不执行）", () => {
  it("studio_members 以 (studio_id, user_id) 唯一，允许一人多工作室", () => {
    const table = sliceBetween(
      studiosMigration,
      "create table if not exists public.studio_members",
      "create table if not exists public.studio_invites",
    );
    expect(table).toMatch(/unique \(studio_id, user_id\)/);
    expect(table).not.toMatch(/unique \(user_id\)/);
    expect(table).toMatch(/'owner','manager','roaster','viewer'/);
    expect(table).not.toMatch(/staff/);
  });

  it("成员判断按指定工作室查 studio_members，不用 profiles、owner_id 或 metadata", () => {
    const helper = sliceBetween(
      studiosMigration,
      "create or replace function private.is_studio_member",
      "create or replace function private.has_studio_role",
    );
    expect(helper).toMatch(/from public\.studio_members/);
    expect(helper).toMatch(/m\.studio_id = p_studio_id/);
    expect(helper).toMatch(/auth\.uid\(\)/);
    expect(helper).not.toMatch(/profiles|owner_id|raw_user_meta_data/);
  });

  it("接受邀请的仓库函数只写入受邀工作室的成员，不插入新工作室", () => {
    const fn = sliceBetween(
      acceptMigration,
      "create or replace function public.accept_studio_invite",
      "revoke all on function public.accept_studio_invite",
    );
    expect(fn).toMatch(/insert into public\.studio_members/i);
    expect(fn).toMatch(/v_invite\.studio_id/);
    expect(fn).toMatch(/'role', v_invite\.role/);
    expect(fn).not.toMatch(/insert into public\.studios/i);
  });

  it("应用源码没有注册时创建工作室的调用", () => {
    const sources = listAppSources(resolve(process.cwd(), "src"))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    expect(sources).not.toMatch(/\.signUp\s*\(/);
    expect(sources).not.toMatch(/from\(["']studios["']\)/);
    expect(sources).not.toMatch(/insert into public\.studios/i);
  });

  it("成员变更与撤销按目标工作室取操作者角色", () => {
    const members = readRepo("src/app/api/studio/members/route.ts");
    const patch = members.split("export async function PATCH")[1] ?? "";
    expect(patch).toMatch(/\.eq\("studio_id", target\.studio_id\)/);
    expect(patch).toMatch(/decideMemberMutation/);
    expect(patch).not.toMatch(/\.limit\(1\)/);
    expect(patch).not.toMatch(/profiles|raw_user_meta_data|owner_id/);

    const invites = readRepo("src/app/api/studio/invites/route.ts");
    const revoke = invites.split("export async function DELETE")[1] ?? "";
    expect(revoke).toMatch(/\.eq\("studio_id", invite\.studio_id\)/);
    expect(revoke).toMatch(/decideInviteRevoke/);
    expect(revoke).not.toMatch(/\.limit\(1\)/);

    const accept = readRepo("src/app/api/studio/invites/accept/route.ts");
    expect(accept).toMatch(/readRetainedAcceptRole/);
    expect(accept).toMatch(/createServerSupabaseClient/);
    expect(accept).not.toMatch(/service_role|createServiceRole/);
    expect(accept).not.toMatch(/from\(["']studios["']\)/);
  });

  it("带工作室 id 的邀请创建核对该工作室的 active 角色", () => {
    const post =
      readRepo("src/app/api/studio/invites/route.ts").split(
        "export async function POST",
      )[1] ?? "";
    const body = post.split("export async function DELETE")[0] ?? "";
    expect(body).toMatch(/\.eq\("studio_id", studioId\)/);
    expect(body).toMatch(/decideInviteCreate/);
  });
});

describe("ADR-007 当前工作室不再取第一条成员", () => {
  it("运行时、成员列表、邀请、同步和取消写入都不按 created_at 取第一条", () => {
    const runtime = readRepo("src/db/runtime.ts");
    const context = readRepo("src/lib/active-studio-context.ts");
    const membersGet =
      readRepo("src/app/api/studio/members/route.ts").split(
        "export async function GET",
      )[1]?.split("export async function PATCH")[0] ?? "";
    const invitePost =
      readRepo("src/app/api/studio/invites/route.ts").split(
        "export async function POST",
      )[1]?.split("export async function DELETE")[0] ?? "";
    const syncGet =
      readRepo("src/app/api/studio/sync/route.ts").split(
        "export async function GET",
      )[1]?.split("export async function POST")[0] ?? "";
    const trusted = readRepo("src/lib/trusted-write.ts");

    for (const source of [runtime, context, membersGet, invitePost, syncGet, trusted]) {
      expect(source).not.toMatch(/\.limit\(1\)/);
    }
    for (const source of [runtime, context, invitePost, syncGet, trusted]) {
      expect(source).not.toMatch(/\.order\("created_at"/);
    }
    expect(membersGet).toMatch(/active\.studioId/);
    expect(readRepo("src/lib/active-studio.ts")).toMatch(/active_studio_id/);
    expect(context).toMatch(/ACTIVE_STUDIO_COOKIE/);
    expect(context).not.toMatch(/localStorage/);
    expect(runtime).toMatch(/resolveActiveMembership/);
  });
});

describe("ADR-007 已知缺口", () => {
  it.skip("P-05 尚未 Staging 验证：历史注册触发器仍会建工作室，候选迁移不得视为完成", () => {
    const from = studiosMigration.lastIndexOf(
      "create or replace function private.handle_new_user",
    );
    const historical = studiosMigration.slice(from);
    expect(historical).toMatch(/insert into public\.studios/i);
    expect(
      readRepo("supabase/migrations/20261129_p05_candidate_signup_profile_only.sql"),
    ).toMatch(/STAGING_VERIFIED/);
  });
});

type ScriptResult = {
  data: unknown;
  error: { message: string } | null;
};

const state = vi.hoisted(() => ({
  user: { id: "user-a" } as { id: string } | null,
  queues: new Map<string, ScriptResult[]>(),
  ops: [] as Array<{ table: string; op: string; payload?: unknown }>,
}));

vi.mock("@/lib/supabase/env", () => ({
  isSupabaseConfigured: () => true,
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: state.user } }),
    },
    from: (table: string) => {
      const self = {
        select: () => self,
        eq: () => self,
        in: () => self,
        is: () => self,
        order: () => self,
        limit: () => self,
        update: (payload: unknown) => {
          state.ops.push({ table, op: "update", payload });
          return self;
        },
        insert: (payload: unknown) => {
          state.ops.push({ table, op: "insert", payload });
          return self;
        },
        maybeSingle: async () => take(table),
        single: async () => take(table),
      };
      return self;
    },
    rpc: async (fn: string, payload: unknown) => {
      state.ops.push({ table: fn, op: "rpc", payload });
      return take(fn);
    },
  }),
}));

function take(table: string): ScriptResult {
  const queue = state.queues.get(table) ?? [];
  const next = queue.shift();
  state.queues.set(table, queue);
  return next ?? { data: null, error: { message: "NO_SCRIPT" } };
}

function enqueue(table: string, result: ScriptResult) {
  const queue = state.queues.get(table) ?? [];
  queue.push(result);
  state.queues.set(table, queue);
}

import { POST as acceptInvite } from "@/app/api/studio/invites/accept/route";
import { PATCH as patchMember } from "@/app/api/studio/members/route";

function jsonRequest(url: string, method: string, body: unknown) {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  state.user = { id: "user-a" };
  state.queues = new Map();
  state.ops = [];
});

describe("ADR-007 路由：不沿用另一个工作室的角色（mock，非真实后端）", () => {
  it("目标工作室没有成员行时拒绝变更，且不发出更新", async () => {
    enqueue("studio_members", {
      data: {
        id: "m-b",
        studio_id: "studio-b",
        role: "viewer",
        status: "active",
      },
      error: null,
    });
    enqueue("studio_members", { data: null, error: null });

    const response = await patchMember(
      jsonRequest("http://fixture.local/api/studio/members", "PATCH", {
        memberId: "m-b",
        role: "roaster",
      }),
    );
    const json = await response.json();
    expect(response.status).toBe(403);
    expect(json.error.code).toBe("FORBIDDEN");
    expect(state.ops.some((op) => op.op === "update")).toBe(false);
    expect(state.ops.some((op) => op.table === "studios")).toBe(false);
  });

  it("只采用目标工作室返回的角色，烘豆师不能借老板身份改成员", async () => {
    enqueue("studio_members", {
      data: {
        id: "m-b",
        studio_id: "studio-b",
        role: "viewer",
        status: "active",
      },
      error: null,
    });
    enqueue("studio_members", { data: { role: "roaster" }, error: null });

    const response = await patchMember(
      jsonRequest("http://fixture.local/api/studio/members", "PATCH", {
        memberId: "m-b",
        role: "manager",
      }),
    );
    const json = await response.json();
    expect(response.status).toBe(403);
    expect(json.error.code).toBe("FORBIDDEN");
    expect(state.ops.some((op) => op.op === "update")).toBe(false);
  });

  it("接受邀请回传该次 RPC 的角色，并且不插入工作室", async () => {
    enqueue("accept_studio_invite", {
      data: { ok: true, studioId: "studio-b", role: "viewer" },
      error: null,
    });
    const response = await acceptInvite(
      jsonRequest("http://fixture.local/api/studio/invites/accept", "POST", {
        token: "synthetic-token",
      }),
    );
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.value.studioId).toBe("studio-b");
    expect(json.value.role).toBe("viewer");
    expect(state.ops.some((op) => op.op === "insert")).toBe(false);
    expect(state.ops.some((op) => op.table === "studios")).toBe(false);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * mock Supabase 与 Cookie。没有数据库，也没有打到 Staging。
 */

const STUDIO_A = "11111111-1111-4111-8111-111111111111";
const STUDIO_B = "22222222-2222-4222-8222-222222222222";

type ScriptResult = {
  data: unknown;
  error: { message: string } | null;
};

const state = vi.hoisted(() => ({
  configured: true,
  cookie: null as string | null,
  user: { id: "user-a", email_confirmed_at: "2026-01-01" } as { id: string; email_confirmed_at?: string } | null,
  queues: new Map<string, ScriptResult[]>(),
  filters: [] as Array<{ table: string; column: string; value: string }>,
  ops: [] as Array<{ table: string; op: string; payload?: unknown }>,
  sets: [] as Array<{
    name: string;
    value: string;
    options: { httpOnly?: boolean };
  }>,
}));

vi.mock("@/lib/supabase/env", () => ({
  isSupabaseConfigured: () => state.configured,
  getSupabaseUrl: () => "http://fixture.local",
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "active_studio_id" && state.cookie
        ? { name, value: state.cookie }
        : undefined,
    set: (
      name: string,
      value: string,
      options: { httpOnly?: boolean },
    ) => {
      state.sets.push({ name, value, options });
    },
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  getAuthUser: async () => state.user,
  createServerSupabaseClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: state.user } }),
    },
    from: (table: string) => {
      const self = {
        select: () => self,
        eq: (column: string, value: string) => {
          state.filters.push({ table, column, value });
          return self;
        },
        neq: () => self,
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
        then: (
          resolve: (value: ScriptResult) => unknown,
          reject?: (reason: unknown) => unknown,
        ) => Promise.resolve(take(table)).then(resolve, reject),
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

import { GET as getActive, POST as switchStudio } from "./active/route";
import { GET as listInvites, POST as createInvite } from "./invites/route";
import { GET as listMembers } from "./members/route";
import { GET as syncGet, POST as syncPost } from "./sync/route";
import { assertTrustedCancel } from "@/lib/trusted-write";

function jsonRequest(url: string, method: string, body?: unknown) {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json", origin: new URL(url).origin },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  state.configured = true;
  state.cookie = null;
  state.user = { id: "user-a", email_confirmed_at: "2026-01-01" };
  state.queues = new Map();
  state.filters = [];
  state.ops = [];
  state.sets = [];
});

describe("多 Workspace 上下文（mock，非真实后端）", () => {
  it("没有 Cookie 时成员列表 fail-closed，且不查询成员", async () => {
    const response = await listMembers(new Request("https://example.test/api/studio/members"));
    const json = await response.json();
    expect(response.status).toBe(409);
    expect(json.error.code).toBe("NO_ACTIVE_STUDIO");
    expect(state.filters).toHaveLength(0);
  });

  it("被篡改的 Cookie 不落到另一个工作室", async () => {
    state.cookie = "owner";
    const response = await listMembers(new Request("https://example.test/api/studio/members"));
    expect(response.status).toBe(409);
    expect(state.filters).toHaveLength(0);
  });

  it("同一用户在两个工作室角色不同，当前角色只取 Cookie 指向的那一行", async () => {
    state.cookie = STUDIO_B;
    enqueue("studio_members", {
      data: {
        studio_id: STUDIO_B,
        role: "roaster",
        studios: { name: "工坊 B", created_by: "user-b" },
      },
      error: null,
    });
    enqueue("studio_members", { data: [], error: null });

    const response = await listMembers(new Request("https://example.test/api/studio/members"));
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.value.studio.id).toBe(STUDIO_B);
    expect(json.value.studio.role).toBe("roaster");
    expect(state.filters.some((filter) => filter.value === STUDIO_A)).toBe(false);
    expect(
      state.filters.some(
        (filter) => filter.column === "studio_id" && filter.value === STUDIO_B,
      ),
    ).toBe(true);
  });

  it("Cookie 指向的工作室没有成员行时，不借用别处的老板角色", async () => {
    state.cookie = STUDIO_B;
    enqueue("studio_members", { data: null, error: null });
    const response = await listMembers(new Request("https://example.test/api/studio/members"));
    const json = await response.json();
    expect(response.status).toBe(409);
    expect(json.error.code).toBe("NO_ACTIVE_STUDIO");
    expect(JSON.stringify(json)).not.toContain("owner");
  });

  it("切换工作室前先核对成员关系，请求体里的角色无效", async () => {
    enqueue("studio_members", {
      data: {
        studio_id: STUDIO_A,
        role: "viewer",
        studios: { name: "工坊 A", created_by: "user-a" },
      },
      error: null,
    });
    const response = await switchStudio(
      jsonRequest("http://fixture.local/api/studio/active", "POST", {
        studioId: STUDIO_A,
        role: "owner",
      }),
    );
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.value.role).toBe("viewer");
    expect(json.value.studioId).toBe(STUDIO_A);
    expect(state.sets).toEqual([
      expect.objectContaining({
        name: "active_studio_id",
        value: STUDIO_A,
        options: expect.objectContaining({ httpOnly: true }),
      }),
    ]);
  });

  it("不是目标工作室成员时不写 Cookie", async () => {
    enqueue("studio_members", { data: null, error: null });
    const response = await switchStudio(
      jsonRequest("http://fixture.local/api/studio/active", "POST", {
        studioId: STUDIO_A,
      }),
    );
    expect(response.status).toBe(403);
    expect(state.sets).toHaveLength(0);
  });

  it("缺少上下文时不能创建邀请", async () => {
    const response = await createInvite(
      jsonRequest("http://fixture.local/api/studio/invites", "POST", {
        email: "person@example.com",
        role: "roaster",
      }),
    );
    expect(response.status).toBe(409);
    expect(state.ops.some((op) => op.op === "rpc")).toBe(false);
  });

  it("未带工作室 id 的邀请使用已校验的当前工作室，而不是另一工作室", async () => {
    state.cookie = STUDIO_B;
    enqueue("studio_members", {
      data: {
        studio_id: STUDIO_B,
        role: "manager",
        studios: { name: "工坊 B", created_by: "user-b" },
      },
      error: null,
    });
    enqueue("create_studio_invite_v3", {
      data: {
        id: "inv-b",
        studio_id: STUDIO_B,
        email: "person@example.com",
        role: "roaster",
        expires_at: "2026-12-01T00:00:00.000Z",
      },
      error: null,
    });
    const response = await createInvite(
      jsonRequest("http://fixture.local/api/studio/invites", "POST", {
        email: "person@example.com",
        role: "roaster",
      }),
    );
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.value.studioId).toBe(STUDIO_B);
    const invocation = state.ops.find((op) => op.op === "rpc");
    expect(invocation?.payload).toMatchObject({ p_studio_id: STUDIO_B });
    expect(state.filters.some((filter) => filter.value === STUDIO_A)).toBe(false);
  });

  it("显式指定的工作室不会改用 Cookie 里另一个工作室的角色", async () => {
    state.cookie = STUDIO_B;
    enqueue("studio_members", { data: { role: "owner", studio_id: STUDIO_B }, error: null });
    const response = await createInvite(
      jsonRequest("http://fixture.local/api/studio/invites", "POST", {
        email: "person@example.com",
        role: "roaster",
        studioId: STUDIO_A,
      }),
    );
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("STUDIO_CHANGED");
    expect(state.ops.some((op) => op.op === "rpc")).toBe(false);
    expect(state.filters.some((filter) => filter.value === STUDIO_B)).toBe(true);
    expect(state.filters.some((filter) => filter.value === STUDIO_A)).toBe(false);
  });

  it("邀请列表即使属于多个工作室，也只查询当前工作室", async () => {
    state.cookie = STUDIO_B;
    enqueue("studio_members", { data: { studio_id: STUDIO_B, role: "manager" }, error: null });
    enqueue("studio_invites", { data: [], error: null });
    const response = await listInvites();
    expect(response.status).toBe(200);
    expect((await response.json()).value.studioId).toBe(STUDIO_B);
    expect(state.filters).toContainEqual({ table: "studio_invites", column: "studio_id", value: STUDIO_B });
    expect(state.filters.some((filter) => filter.value === STUDIO_A)).toBe(false);
  });

  it("邮箱未验证时不切换工作室、也不查询成员", async () => {
    state.user = { id: "user-a" };
    const response = await switchStudio(jsonRequest("http://fixture.local/api/studio/active", "POST", {
      studioId: STUDIO_A,
    }));
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("EMAIL_UNVERIFIED");
    expect(state.filters).toHaveLength(0);
    expect(state.sets).toHaveLength(0);
  });

  it("同步状态在没有上下文时不返回角色", async () => {
    const response = await syncGet();
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.value.role).toBeNull();
    expect(json.value.studioId).toBeNull();
    expect(json.value.activeStudio).toBe(false);
  });

  it("同步心跳只更新当前工作室", async () => {
    state.cookie = STUDIO_B;
    enqueue("studio_members", {
      data: {
        studio_id: STUDIO_B,
        role: "roaster",
        studios: { name: "工坊 B", created_by: "user-b" },
      },
      error: null,
    });
    enqueue("touch_studio_membership_v2", { data: null, error: null });
    const response = await syncPost();
    expect(response.status).toBe(200);
    expect(state.ops).toContainEqual({ table: "touch_studio_membership_v2", op: "rpc", payload: { p_studio_id: STUDIO_B } });
    expect(
      state.filters.filter(
        (filter) => filter.column === "studio_id" && filter.value === STUDIO_B,
      ).length,
    ).toBeGreaterThan(0);
    expect(state.filters.some((filter) => filter.value === STUDIO_A)).toBe(false);
  });

  it("取消批次使用当前工作室角色，viewer 被拒绝", async () => {
    state.cookie = STUDIO_A;
    enqueue("studio_members", {
      data: {
        studio_id: STUDIO_A,
        role: "viewer",
        studios: { name: "工坊 A", created_by: "user-a" },
      },
      error: null,
    });
    await expect(assertTrustedCancel()).rejects.toThrow(/只读/);
  });

  it("读取当前工作室时返回 Cookie 工作室的角色", async () => {
    state.cookie = STUDIO_A;
    enqueue("studio_members", {
      data: {
        studio_id: STUDIO_A,
        role: "owner",
        studios: { name: "工坊 A", created_by: "user-a" },
      },
      error: null,
    });
    const response = await getActive();
    const json = await response.json();
    expect(json.value).toEqual({ studioId: STUDIO_A, role: "owner" });
  });
});

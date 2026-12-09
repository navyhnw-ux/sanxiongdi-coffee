import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 这些用例替换了 Supabase 客户端，没有数据库凭据，也没有打到 Staging。
 * 通过只说明路由在 mock 下的 HTTP 合同，不能称作真实 Web 或线上通过。
 */

type ScriptResult = {
  data: unknown;
  error: { message: string } | null;
};

const state = vi.hoisted(() => ({
  configured: true,
  user: { id: "user-a" } as { id: string } | null,
  queues: new Map<string, ScriptResult[]>(),
  ops: [] as Array<{ table: string; op: string; payload?: unknown }>,
  creates: 0,
}));

vi.mock("@/lib/supabase/env", () => ({
  isSupabaseConfigured: () => state.configured,
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => {
    state.creates += 1;
    return {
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
          maybeSingle: async () => take(table, "maybeSingle"),
          single: async () => take(table, "single"),
        };
        return self;
      },
      rpc: async (fn: string, payload: unknown) => {
        state.ops.push({ table: fn, op: "rpc", payload });
        return take(fn, "rpc");
      },
    };
  },
}));

function take(table: string, op: string): ScriptResult {
  state.ops.push({ table, op });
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

function updates() {
  return state.ops.filter((op) => op.op === "update");
}

import { POST as acceptInvite } from "./invites/accept/route";
import { DELETE as revokeInvite, POST as createInvite } from "./invites/route";
import { PATCH as patchMember } from "./members/route";

function jsonRequest(url: string, method: string, body?: unknown) {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json", origin: new URL(url).origin },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  state.configured = true;
  state.user = { id: "user-a" };
  state.queues = new Map();
  state.ops = [];
  state.creates = 0;
});

describe("成员 PATCH（mock Supabase，非真实后端）", () => {
  it("未配置云端时走本地预览，不调用 Supabase", async () => {
    state.configured = false;
    const response = await patchMember(
      jsonRequest("http://fixture.local/api/studio/members", "PATCH", {
        memberId: "m1",
        role: "viewer",
      }),
    );
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.value.mode).toBe("local");
    expect(state.creates).toBe(0);
  });

  it("0 行更新不再返回成功", async () => {
    enqueue("studio_members", {
      data: { id: "m1", studio_id: "studio-a", role: "viewer", status: "active" },
      error: null,
    });
    enqueue("studio_members", { data: { role: "manager" }, error: null });
    enqueue("studio_members", { data: null, error: null });

    const response = await patchMember(
      jsonRequest("http://fixture.local/api/studio/members", "PATCH", {
        memberId: "m1",
        role: "roaster",
      }),
    );
    const json = await response.json();
    expect(response.status).toBe(403);
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("UPDATE_REJECTED");
    expect(updates()).toHaveLength(1);
  });

  it("manager 改 owner 或给自己升 owner 时返回 403，且不发出更新", async () => {
    enqueue("studio_members", {
      data: { id: "owner-row", studio_id: "studio-a", role: "owner", status: "active" },
      error: null,
    });
    enqueue("studio_members", { data: { role: "manager" }, error: null });
    const demote = await patchMember(
      jsonRequest("http://fixture.local/api/studio/members", "PATCH", {
        memberId: "owner-row",
        role: "viewer",
      }),
    );
    expect(demote.status).toBe(403);
    expect((await demote.json()).error.code).toBe("OWNER_REQUIRED");

    state.ops = [];
    state.queues = new Map();
    enqueue("studio_members", {
      data: { id: "self", studio_id: "studio-a", role: "manager", status: "active" },
      error: null,
    });
    enqueue("studio_members", { data: { role: "manager" }, error: null });
    const promote = await patchMember(
      jsonRequest("http://fixture.local/api/studio/members", "PATCH", {
        memberId: "self",
        role: "owner",
      }),
    );
    expect(promote.status).toBe(403);
    expect((await promote.json()).error.code).toBe("OWNER_REQUIRED");
    expect(updates()).toHaveLength(0);
  });

  it("成功时返回数据库行上的角色，而不是请求里的角色", async () => {
    enqueue("studio_members", {
      data: { id: "m1", studio_id: "studio-a", role: "viewer", status: "active" },
      error: null,
    });
    enqueue("studio_members", { data: { role: "owner" }, error: null });
    enqueue("studio_members", {
      data: { id: "m1", role: "viewer", status: "active" },
      error: null,
    });
    const response = await patchMember(
      jsonRequest("http://fixture.local/api/studio/members", "PATCH", {
        memberId: "m1",
        role: "manager",
      }),
    );
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.value.role).toBe("viewer");
  });

  it("看不到目标成员时 404，数据库拒绝 owner 时给出业务原因", async () => {
    enqueue("studio_members", { data: null, error: null });
    const missing = await patchMember(
      jsonRequest("http://fixture.local/api/studio/members", "PATCH", {
        memberId: "other-studio",
        role: "viewer",
      }),
    );
    expect(missing.status).toBe(404);

    state.queues = new Map();
    enqueue("studio_members", {
      data: { id: "m1", studio_id: "studio-a", role: "viewer", status: "active" },
      error: null,
    });
    enqueue("studio_members", { data: { role: "owner" }, error: null });
    enqueue("studio_members", {
      data: null,
      error: { message: "OWNER_REQUIRED" },
    });
    const raced = await patchMember(
      jsonRequest("http://fixture.local/api/studio/members", "PATCH", {
        memberId: "m1",
        status: "removed",
      }),
    );
    const json = await raced.json();
    expect(raced.status).toBe(403);
    expect(json.error.code).toBe("OWNER_REQUIRED");
    expect(json.error.message).toContain("老板");
  });

  it("staff 角色请求被拒绝", async () => {
    const response = await patchMember(
      jsonRequest("http://fixture.local/api/studio/members", "PATCH", {
        memberId: "m1",
        role: "staff",
      }),
    );
    const json = await response.json();
    expect(response.status).toBe(400);
    expect(json.error.code).toBe("INVALID_INPUT");
    expect(state.ops).toHaveLength(0);
  });
});

describe("邀请接受与撤销（mock Supabase，非真实后端）", () => {
  it("接受邀请回传 RPC 实际角色", async () => {
    enqueue("accept_studio_invite", {
      data: { ok: true, studioId: "studio-a", role: "owner" },
      error: null,
    });
    const response = await acceptInvite(
      jsonRequest("http://fixture.local/api/studio/invites/accept", "POST", {
        token: "synthetic-token",
      }),
    );
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.value.role).toBe("owner");
    expect(json.value.studioId).toBe("studio-a");
    expect(json.value.message).toBe("已加入工作室");
  });

  it("RPC 没有角色时不编造邀请角色", async () => {
    enqueue("accept_studio_invite", {
      data: { ok: true, studioId: "studio-a" },
      error: null,
    });
    const response = await acceptInvite(
      jsonRequest("http://fixture.local/api/studio/invites/accept", "POST", {
        token: "synthetic-token",
      }),
    );
    const json = await response.json();
    expect(json.ok).toBe(true);
    expect(json.value.role).toBeNull();
  });

  it("空邮箱或不匹配邮箱仍映射为 EMAIL_MISMATCH", async () => {
    enqueue("accept_studio_invite", {
      data: null,
      error: { message: "EMAIL_MISMATCH" },
    });
    const response = await acceptInvite(
      jsonRequest("http://fixture.local/api/studio/invites/accept", "POST", {
        token: "synthetic-token",
      }),
    );
    const json = await response.json();
    expect(response.status).toBe(403);
    expect(json.error.code).toBe("EMAIL_MISMATCH");
    expect(json.error.message).toContain("受邀邮箱");
  });

  it("受邀人撤销邀请不再返回成功", async () => {
    enqueue("studio_invites", {
      data: { id: "inv-1", studio_id: "studio-a" },
      error: null,
    });
    enqueue("studio_members", { data: null, error: null });
    const response = await revokeInvite(
      new Request("http://fixture.local/api/studio/invites?id=inv-1", {
        method: "DELETE", headers: { origin: "http://fixture.local" },
      }),
    );
    const json = await response.json();
    expect(response.status).toBe(403);
    expect(json.ok).toBe(false);
    expect(updates()).toHaveLength(0);
  });

  it("0 行撤销返回 UPDATE_REJECTED", async () => {
    enqueue("studio_invites", {
      data: { id: "inv-1", studio_id: "studio-a" },
      error: null,
    });
    enqueue("studio_members", { data: { role: "manager" }, error: null });
    enqueue("studio_invites", { data: null, error: null });
    const response = await revokeInvite(
      new Request("http://fixture.local/api/studio/invites?id=inv-1", {
        method: "DELETE", headers: { origin: "http://fixture.local" },
      }),
    );
    const json = await response.json();
    expect(response.status).toBe(403);
    expect(json.error.code).toBe("UPDATE_REJECTED");
  });

  it("指定工作室时，viewer 不能创建邀请，manager 可以", async () => {
    enqueue("studio_members", { data: { role: "viewer" }, error: null });
    const denied = await createInvite(
      jsonRequest("http://fixture.local/api/studio/invites", "POST", {
        email: "person@example.com",
        role: "roaster",
        studioId: "studio-b",
      }),
    );
    expect(denied.status).toBe(403);
    expect(state.ops.some((op) => op.op === "insert")).toBe(false);

    state.ops = [];
    state.queues = new Map();
    enqueue("studio_members", { data: { role: "manager" }, error: null });
    enqueue("studio_invites", {
      data: {
        id: "inv-2",
        email: "person@example.com",
        role: "roaster",
        expires_at: "2026-12-01T00:00:00.000Z",
      },
      error: null,
    });
    const allowed = await createInvite(
      jsonRequest("http://fixture.local/api/studio/invites", "POST", {
        email: "person@example.com",
        role: "roaster",
        studioId: "studio-a",
      }),
    );
    const json = await allowed.json();
    expect(allowed.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.value.role).toBe("roaster");
    expect(state.ops.some((op) => op.op === "insert")).toBe(true);
  });

  it("不能邀请 owner", async () => {
    const response = await createInvite(
      jsonRequest("http://fixture.local/api/studio/invites", "POST", {
        email: "person@example.com",
        role: "owner",
        studioId: "studio-a",
      }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.message).toBe("角色不可邀请");
    expect(state.creates).toBe(0);
  });
});

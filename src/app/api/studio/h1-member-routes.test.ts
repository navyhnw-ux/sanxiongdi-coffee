import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 这些用例替换了 Supabase 客户端，没有数据库凭据，也没有打到 Staging。
 * 通过只说明路由在 mock 下的 HTTP 合同，不能称作真实 Web 或线上通过。
 */

const STUDIO = "11111111-1111-4111-8111-111111111111";
const INVITE = "22222222-2222-4222-8222-222222222222";

type ScriptResult = {
  data: unknown;
  error: { message: string; code?: string } | null;
};

const state = vi.hoisted(() => ({
  configured: true,
  user: { id: "user-a", email_confirmed_at: "2026-01-01" } as { id: string; email_confirmed_at?: string } | null,
  queues: new Map<string, ScriptResult[]>(),
  ops: [] as Array<{ table: string; op: string; payload?: unknown }>,
  creates: 0,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => ({ name: "active_studio_id", value: STUDIO }),
    set: () => undefined,
  }),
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

function active(role: string) {
  enqueue("studio_members", { data: { studio_id: STUDIO, role }, error: null });
}

function updates() {
  return state.ops.filter((op) => op.op === "update");
}

import { POST as acceptInvite } from "./invites/accept/route";
import { DELETE as revokeInvite, POST as createInvite } from "./invites/route";
import { PATCH as patchMember } from "./members/route";
import { PATCH as supplementApplication, POST as applyStudio } from "./applications/route";
import { POST as identityAction } from "../identity/route";

function jsonRequest(url: string, method: string, body?: unknown) {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json", origin: new URL(url).origin },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  state.configured = true;
  state.user = { id: "user-a", email_confirmed_at: "2026-01-01" };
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
    active("manager");
    enqueue("studio_members", {
      data: { id: "m1", studio_id: STUDIO, role: "viewer", status: "active" },
      error: null,
    });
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
    active("manager");
    enqueue("studio_members", {
      data: { id: "owner-row", studio_id: STUDIO, role: "owner", status: "active" },
      error: null,
    });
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
    active("manager");
    enqueue("studio_members", {
      data: { id: "self", studio_id: STUDIO, role: "manager", status: "active" },
      error: null,
    });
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
    active("owner");
    enqueue("studio_members", {
      data: { id: "m1", studio_id: STUDIO, role: "viewer", status: "active" },
      error: null,
    });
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
    active("owner");
    enqueue("studio_members", { data: null, error: null });
    const missing = await patchMember(
      jsonRequest("http://fixture.local/api/studio/members", "PATCH", {
        memberId: "other-studio",
        role: "viewer",
      }),
    );
    expect(missing.status).toBe(404);

    state.queues = new Map();
    active("owner");
    enqueue("studio_members", {
      data: { id: "m1", studio_id: STUDIO, role: "viewer", status: "active" },
      error: null,
    });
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
  it("管理邀请只提交令牌摘要，不接受客户端伪造的角色或工作室", async () => {
    enqueue("accept_studio_invite", {
      data: { ok: true, studioId: STUDIO, role: "manager" }, error: null,
    });
    const response = await acceptInvite(jsonRequest("http://fixture.local/api/studio/invites/accept", "POST", {
      token: "m".repeat(43), action: "accept", role: "owner", platformAdmin: true, studioId: INVITE,
    }));
    expect((await response.json()).value).toEqual({ message: "已加入工作室", studioId: STUDIO, role: "manager" });
    expect(state.ops.find((op) => op.table === "accept_studio_invite" && op.payload)?.payload)
      .toEqual({ p_token_hash: expect.stringMatching(/^[a-f0-9]{64}$/) });
  });

  it("未验证邮箱无法接受管理邀请", async () => {
    state.user = { id: "pending" };
    const response = await acceptInvite(jsonRequest("http://fixture.local/api/studio/invites/accept", "POST", {
      token: "m".repeat(43),
    }));
    expect(response.status).toBe(403);
    expect(state.ops).toEqual([]);
  });

  it("接受邀请回传 RPC 实际角色", async () => {
    enqueue("accept_studio_invite", {
      data: { ok: true, studioId: STUDIO, role: "owner" },
      error: null,
    });
    const response = await acceptInvite(
      jsonRequest("http://fixture.local/api/studio/invites/accept", "POST", {
        token: "synthetic-token-for-route-check",
      }),
    );
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.value.role).toBe("owner");
    expect(json.value.studioId).toBe(STUDIO);
    expect(json.value.message).toBe("已加入工作室");
  });

  it("RPC 没有角色时不编造邀请角色", async () => {
    enqueue("accept_studio_invite", {
      data: { ok: true, studioId: STUDIO },
      error: null,
    });
    const response = await acceptInvite(
      jsonRequest("http://fixture.local/api/studio/invites/accept", "POST", {
        token: "synthetic-token-for-route-check",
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
        token: "synthetic-token-for-route-check",
      }),
    );
    const json = await response.json();
    expect(response.status).toBe(403);
    expect(json.error.code).toBe("EMAIL_MISMATCH");
    expect(json.error.message).toContain("受邀邮箱");
  });

  it("受邀人撤销邀请不再返回成功", async () => {
    active("viewer");
    const response = await revokeInvite(
      new Request(`http://fixture.local/api/studio/invites?id=${INVITE}`, {
        method: "DELETE", headers: { origin: "http://fixture.local" },
      }),
    );
    expect(response.status).toBe(403);
    expect((await response.json()).ok).toBe(false);
    expect(state.ops.some((event) => event.op === "rpc")).toBe(false);
  });

  it("其他工作室或不存在的邀请撤销返回 404", async () => {
    active("manager");
    enqueue("revoke_studio_invite_v3", { data: null, error: { message: "NOT_FOUND", code: "P0002" } });
    const response = await revokeInvite(
      new Request(`http://fixture.local/api/studio/invites?id=${INVITE}`, {
        method: "DELETE", headers: { origin: "http://fixture.local" },
      }),
    );
    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("NOT_FOUND");
    expect(state.ops).toContainEqual({ table: "revoke_studio_invite_v3", op: "rpc", payload: {
      p_id: INVITE, p_studio_id: STUDIO,
    } });
  });

  it("当前工作室的 viewer 不得创建邀请，manager 只能邀请低权限成员", async () => {
    for (const [actor, role] of [["viewer", "roaster"], ["manager", "manager"]]) {
      active(actor);
      const denied = await createInvite(
        jsonRequest("http://fixture.local/api/studio/invites", "POST", {
          email: "person@example.com", role, studioId: STUDIO,
        }),
      );
      expect(denied.status).toBe(403);
      expect(state.ops.some((event) => event.op === "rpc")).toBe(false);
    }

    active("manager");
    enqueue("create_studio_invite_v3", {
      data: { id: INVITE, email: "person@example.com", role: "roaster", studio_id: STUDIO,
        expires_at: "2026-12-13T00:00:00.000Z" },
      error: null,
    });
    const allowed = await createInvite(
      jsonRequest("http://fixture.local/api/studio/invites", "POST", {
        email: "person@example.com", role: "roaster", studioId: STUDIO,
      }),
    );
    const json = await allowed.json();
    expect(allowed.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.value.role).toBe("roaster");
    expect(json.value.delivery).toBe("unconfigured");
    const url = new URL(json.value.link);
    expect(url.pathname).toBe("/invite/accept");
    const token = url.searchParams.get("token");
    const operation = state.ops.find((event) => event.op === "rpc" && event.payload);
    expect(operation?.payload).toMatchObject({
      p_studio_id: STUDIO, p_email: "person@example.com", p_role: "roaster",
      p_hash: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    expect(JSON.stringify(operation)).not.toContain(token);
    expect(allowed.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("认证不可用时创建和接受邀请均返回失败", async () => {
    state.configured = false;
    const response = await createInvite(jsonRequest("http://fixture.local/api/studio/invites", "POST", {
      email: "person@example.com", role: "roaster",
    }));
    expect(response.status).toBe(503);
    const accept = await acceptInvite(jsonRequest("http://fixture.local/api/studio/invites/accept", "POST", {
      token: "synthetic-token-for-route-check",
    }));
    expect(accept.status).toBe(503);
    expect(state.ops).toHaveLength(0);
  });

  it("不能邀请 owner", async () => {
    const response = await createInvite(
      jsonRequest("http://fixture.local/api/studio/invites", "POST", {
        email: "person@example.com",
        role: "owner",
        studioId: STUDIO,
      }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.message).toBe("角色不可邀请。");
    expect(state.creates).toBe(0);
  });
});

describe("工作室申请（mock Supabase，非真实后端）", () => {
  it("只调用提交申请 RPC，旧的直接创建入口返回 409", async () => {
    enqueue("studio_application_submit_v3", {
      data: { id: STUDIO, name: "验收工作室", status: "pending", studioId: null }, error: null,
    });
    const application = await applyStudio(jsonRequest("http://fixture.local/api/studio/applications", "POST", {
      id: STUDIO, name: "验收工作室", details: "隔离验收", status: "active",
    }));
    expect(application.status).toBe(200);
    expect((await application.json()).value.application).toMatchObject({ status: "pending", studioId: null });
    const legacy = await identityAction(jsonRequest("http://fixture.local/api/identity", "POST", {
      action: "create", id: STUDIO, name: "验收工作室",
    }));
    expect(legacy.status).toBe(409);
    expect((await legacy.json()).error.code).toBe("APPLICATION_REQUIRED");
    expect(state.ops.filter(({ payload }) => payload !== undefined)).toEqual([{
      table: "studio_application_submit_v3", op: "rpc",
      payload: { p_request_id: STUDIO, p_name: "验收工作室", p_details: "隔离验收" },
    }]);
  });

  it("未验证邮箱无法补充工作室申请资料", async () => {
    state.user = { id: "user-a" };
    const response = await supplementApplication(jsonRequest("http://fixture.local/api/studio/applications", "PATCH", {
      id: STUDIO, details: "补充资料",
    }));
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("EMAIL_UNVERIFIED");
    expect(state.ops).toHaveLength(0);
  });
});

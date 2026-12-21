import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const { rpc, active, identity } = vi.hoisted(() => ({
  rpc: vi.fn(), active: vi.fn(), identity: vi.fn(),
}));
vi.mock("@/lib/studio-auth-v3", () => ({ verifiedActiveStudio: active, verifiedStudioUser: identity }));

const studio = "aaaa0000-1111-4111-8111-111111111111";
const id = "bbbb0000-1111-4111-8111-111111111111";
const send = (body: object, origin = "https://example.test") => POST(new Request("https://example.test/api/commercial", {
  method: "POST", headers: { origin }, body: JSON.stringify(body),
}));

describe("commercial operations", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    const context = { ok: true, supabase: { rpc } };
    identity.mockResolvedValue(context);
    active.mockResolvedValue({ ...context, active: { studioId: studio, role: "owner" } });
    rpc.mockResolvedValue({ data: {}, error: null });
  });

  it("rejects cross-origin writes and unknown payment actions before authentication", async () => {
    expect((await send({ action: "open_feedback" }, "https://other.test")).status).toBe(403);
    expect((await send({ action: "activate", studio })).status).toBe(400);
    expect(identity).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
  it("does not fall back to a user when active membership is missing", async () => {
    active.mockResolvedValue({ ok: false, response: new Response(null, { status: 401 }) });
    expect((await send({ action: "workspace", studio })).status).toBe(401);
    expect(identity).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
  it("prevents stale tabs from posting feedback to a different workspace", async () => {
    expect((await send({ action: "feedback", id, studio: id, message: "test" })).status).toBe(409);
    expect(rpc).not.toHaveBeenCalled();
  });
  it.each(["overview", "resolve", "close_feedback", "open_feedback"])("requires platform access for %s", async action => {
    rpc.mockResolvedValue({ data: false, error: null });
    expect((await send({ action, id, studio, role: "owner" })).status).toBe(403);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("platform_access_v2");
  });
  it("forwards only scoped fields and honors database rate limits", async () => {
    const body = { action: "feedback", id, studio, message: "  test  ", author: id };
    rpc.mockResolvedValueOnce({ error: { message: "RATE_LIMIT" } });
    expect((await send(body)).status).toBe(429);
    expect(rpc).toHaveBeenCalledWith("commercial_operations_v12", {
      p_action: "feedback", p_id: id, p_message: "test", p_studio: studio,
    });
    expect((await send(body)).headers.get("cache-control")).toBe("private, no-store");
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  configured: vi.fn(),
  getUser: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: mocks.configured }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc }),
}));

import { GET, POST } from "./route";

const id = "10000000-0000-4000-8000-000000000001";
const endpoint = "https://coffee.test/api/platform/applications";

function mutation(body: object, origin = "https://coffee.test") {
  return new Request(endpoint, { method: "POST", headers: { origin }, body: JSON.stringify(body) });
}

describe("platform application handler", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.configured.mockReturnValue(true);
    mocks.getUser.mockResolvedValue({ data: { user: { id, email_confirmed_at: "2026-12-12T00:00:00Z" } } });
  });

  it("fails closed when auth is unavailable or the user's email has not been verified", async () => {
    mocks.configured.mockReturnValueOnce(false);
    expect((await GET(new Request(endpoint))).status).toBe(503);
    mocks.getUser.mockResolvedValueOnce({ data: { user: { id, email_confirmed_at: null } } });
    expect((await GET(new Request(endpoint))).status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("passes only the requested status and offset and honors the database authority", async () => {
    mocks.rpc.mockResolvedValue({ error: { code: "42501" } });
    expect((await GET(new Request(endpoint + "?status=rejected&offset=50"))).status).toBe(403);
    expect(mocks.rpc).toHaveBeenCalledWith("platform_studio_applications_v3", {
      p_status: "rejected", p_offset: 50,
    });
  });

  it("does not reach any RPC for cross-origin reviews or empty rejection reasons", async () => {
    expect((await POST(mutation({ id, action: "approve" }, "https://external.test"))).status).toBe(403);
    expect((await POST(mutation({ id, action: "reject", reason: "   " }))).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("returns the approved application without allowing shared caching", async () => {
    const application = { id, status: "active", studioId: id };
    mocks.rpc.mockResolvedValue({ data: application, error: null });
    const response = await POST(mutation({ id, action: "approve" }));
    expect(mocks.rpc).toHaveBeenCalledWith("platform_review_studio_v3", {
      p_application_id: id, p_decision: "approve", p_reason: null,
    });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ ok: true, value: { application } });
  });

  it("uses the separate lifecycle RPC for an explicitly targeted studio", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    const response = await POST(mutation({ id, action: "resume" }));
    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("platform_studio_state_v3", {
      p_studio_id: id, p_action: "resume",
    });
  });
});

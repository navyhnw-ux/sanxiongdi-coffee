import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/tablet/counter/[...operation]/route";
import { StudioMembershipError } from "@/lib/studio-membership";
import { EXPECTED_STUDIO_HEADER } from "./tablet-counter";

const mocks = vi.hoisted(() => ({
  assertCapability: vi.fn(),
  createOrder: vi.fn(),
  authenticated: vi.fn(),
  membership: vi.fn(),
}));
vi.mock("@/app/api/orders/route", () => ({ POST: mocks.createOrder }));
vi.mock("@/lib/active-studio-context", () => ({ resolveActiveMembership: mocks.membership }));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({}),
  getAuthUser: mocks.authenticated,
}));
vi.mock("@/lib/studio-membership", async (original) => ({
  ...await original<Record<string, unknown>>(),
  assertStudioCapability: mocks.assertCapability,
}));

function post(studioId: string | null, operation = ["orders"]) {
  const headers = new Headers();
  if (studioId !== null) headers.set(EXPECTED_STUDIO_HEADER, studioId);
  return POST(new Request("https://fixture.test/api/tablet/counter/orders", {
    method: "POST",
    headers,
  }), { params: Promise.resolve({ operation }) });
}

describe("iPad counter write authorization", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.authenticated.mockResolvedValue({ id: "operator" });
    mocks.membership.mockResolvedValue({ ok: true, studioId: "studio-a", role: "roaster" });
    mocks.assertCapability.mockResolvedValue(undefined);
    mocks.createOrder.mockResolvedValue(new Response(null, { status: 201 }));
  });

  it.each([null, "studio-b"])("rejects unpinned and mismatched requests (%s)", async (studioId) => {
    expect((await post(studioId)).status).toBe(403);
    expect(mocks.assertCapability).not.toHaveBeenCalled();
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });

  it("rejects a viewer before evaluating entitlement", async () => {
    mocks.membership.mockResolvedValue({ ok: true, studioId: "studio-a", role: "viewer" });
    expect((await post("studio-a")).status).toBe(403);
    expect(mocks.assertCapability).not.toHaveBeenCalled();
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });

  it("rejects an expired or missing counter entitlement", async () => {
    mocks.assertCapability.mockRejectedValue(new StudioMembershipError("ENTITLEMENT_REQUIRED", "未开通"));
    const response = await post("studio-a");
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "ENTITLEMENT_REQUIRED" } });
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });

  it("dispatches the original request only after authorization succeeds", async () => {
    expect((await post("studio-a")).status).toBe(201);
    expect(mocks.assertCapability).toHaveBeenCalledWith({}, "studio-a", "counter");
    expect(mocks.createOrder).toHaveBeenCalledOnce();
  });
});

import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const backend = vi.hoisted(() => ({
  getUser: vi.fn(),
  rpc: vi.fn(),
  resolve: vi.fn(),
}));

vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: () => ({ auth: { getUser: backend.getUser }, rpc: backend.rpc }),
}));
vi.mock("@/lib/active-studio-context", () => ({ resolveActiveMembership: backend.resolve }));

const studioId = "20000000-0000-4000-8000-000000000001";
const otherStudio = "20000000-0000-4000-8000-000000000002";
const host = "https://preview.example.test";

beforeEach(() => {
  vi.resetAllMocks();
  backend.getUser.mockResolvedValue({ data: { user: { id: "user", email_confirmed_at: "confirmed" } } });
  backend.resolve.mockResolvedValue({ ok: true, studioId });
});

function trial(target: string, origin = host) {
  return POST(new Request(`${host}/api/studio/membership`, {
    method: "POST",
    headers: { origin },
    body: JSON.stringify({ studioId: target }),
  }));
}

it("rejects anonymous membership lookups before tenant access", async () => {
  backend.getUser.mockResolvedValue({ data: { user: null } });
  expect((await GET()).status).toBe(401);
  expect(backend.resolve).not.toHaveBeenCalled();
  expect(backend.rpc).not.toHaveBeenCalled();
});

it("does not start a trial for a different studio or cross-origin request", async () => {
  expect((await trial(studioId, "https://other.example.test")).status).toBe(403);
  expect((await trial(otherStudio)).status).toBe(409);
  expect(backend.rpc).not.toHaveBeenCalled();
});

it("preserves database authorization and sends no membership details on rejection", async () => {
  backend.rpc.mockResolvedValue({ error: { code: "42501", message: "private database details" } });
  const response = await trial(studioId);
  expect(response.status).toBe(403);
  expect(await response.text()).not.toContain("private database details");
  expect(backend.rpc).toHaveBeenCalledWith("studio_trial_start_v1", { p_studio_id: studioId });
});

it("discards even successful responses for a different studio", async () => {
  backend.rpc.mockResolvedValue({ data: { studioId: otherStudio, plan: "business" } });
  for (const response of [await GET(), await trial(studioId)]) {
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain(otherStudio);
  }
});

it("preserves usage immediately after starting a trial with the legacy RPC", async () => {
  const snapshot = { studioId, status: "trial", usage: { members: 1, memberLimit: 15 } };
  backend.rpc.mockResolvedValueOnce({ data: { studioId, status: "trial" } })
    .mockResolvedValueOnce({ data: snapshot });
  const response = await trial(studioId);
  expect(response.status).toBe(200);
  expect((await response.json()).value).toEqual(snapshot);
  expect(backend.rpc).toHaveBeenLastCalledWith("studio_membership_v1", { p_studio_id: studioId });
});

it("discards a mismatched refresh after the trial grant", async () => {
  backend.rpc.mockResolvedValueOnce({ data: { studioId } })
    .mockResolvedValueOnce({ data: { studioId: otherStudio, usage: { members: 2 } } });
  const response = await trial(studioId);
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain(otherStudio);
});

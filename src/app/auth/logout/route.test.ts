import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const session = vi.hoisted(() => ({ clear: vi.fn(), signOut: vi.fn() }));
vi.mock("@/lib/active-studio-context", () => ({ clearActiveStudioCookie: session.clear }));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({ auth: { signOut: session.signOut } }),
}));

const host = "https://studio.example.test";
function request(origin: string, accept = "application/json") {
  return new NextRequest(host + "/auth/logout", {
    method: "POST", headers: { origin, accept, "sec-fetch-site": "same-origin" },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  session.signOut.mockResolvedValue({ error: null });
});

it("ends just the browser session before opening invited registration", async () => {
  const response = await POST(request(host));
  expect(session.signOut).toHaveBeenCalledWith({ scope: "local" });
  expect(session.clear).toHaveBeenCalledOnce();
  expect(response.headers.get("location")).toBeNull();
  expect(await response.json()).toEqual({ ok: true });
});

it.each(["null", "https://other.example.test"])("does not sign out for origin %s", async (origin) => {
  expect((await POST(request(origin))).status).toBe(403);
  expect(session.signOut).not.toHaveBeenCalled();
  expect(session.clear).not.toHaveBeenCalled();
});

it("does not report a successful switch if sign out failed", async () => {
  session.signOut.mockResolvedValue({ error: { code: "unavailable" } });
  expect((await POST(request(host))).status).toBe(503);
  expect(session.clear).not.toHaveBeenCalled();
});

it("keeps redirect behavior for the existing logout form", async () => {
  const response = await POST(request(host, "text/html"));
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe(host + "/login");
});

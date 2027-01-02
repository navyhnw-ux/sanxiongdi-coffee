import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { middleware } from "@/middleware";

const auth = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth }) }));
vi.mock("@/lib/supabase/env", () => ({
  isSupabaseConfigured: () => true, getSupabaseUrl: () => "https://qa.invalid",
  getSupabasePublishableKey: () => "test",
}));

beforeEach(() => {
  auth.getUser.mockReset().mockResolvedValue({ data: { user: null } });
});

it.each(["/auth/confirm", "/auth/verify", "/api/identity"])("saves an extra Auth call on %s", async (path) => {
  const result = await middleware(new NextRequest("https://qa.invalid" + path));
  expect(result.status).toBe(200);
  expect(auth.getUser).not.toHaveBeenCalled();
  if (path.startsWith("/auth/")) {
    expect(result.headers.get("cache-control")).toContain("no-store");
    expect(result.headers.get("referrer-policy")).toBe(path === "/auth/verify" ? "origin" : "no-referrer");
  }
});

it.each(["/api/recipes", "/api/identity/other", "/tablet/counter", "/inventory"])("still rejects unsigned business access to %s", async (path) => {
  const result = await middleware(new NextRequest("https://qa.invalid" + path));
  expect(result.status).toBe(path.startsWith("/api/") ? 401 : 307);
  expect(auth.getUser).toHaveBeenCalledTimes(1);
});

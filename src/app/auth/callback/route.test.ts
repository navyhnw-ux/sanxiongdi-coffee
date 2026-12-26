import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";
import { emailReturnMessage, loginInviteDestination } from "@/lib/login-flow";

const auth = vi.hoisted(() => ({ exchange: vi.fn(), configured: true }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({ auth: { exchangeCodeForSession: auth.exchange } }),
}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => auth.configured }));

const origin = "https://os.example.test";
const destination = "/invite/accept?token=" + "i".repeat(43);
async function follow(query: Record<string, string>, next = destination) {
  const response = await GET(new NextRequest(origin + "/auth/callback?" + new URLSearchParams({ next, ...query })));
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  const location = new URL(response.headers.get("location")!);
  expect(location.origin).toBe(origin);
  expect(location.href).not.toContain("fixture-code");
  return location;
}

describe("email verification return", () => {
  beforeEach(() => {
    auth.configured = true;
    auth.exchange.mockReset();
  });

  it("only returns directly to the invitation after a session has been established", async () => {
    auth.exchange.mockResolvedValue({ data: { session: {} }, error: null });
    const result = await follow({ code: "fixture-code" });
    expect(result.pathname + result.search).toBe(destination);
    expect(auth.exchange).toHaveBeenCalledWith("fixture-code");
  });

  it.each(["bad_code_verifier", "flow_state_not_found", "flow_state_expired", "validation_failed", undefined])(
    "opens password login with the original invite when the session exchange fails (%s)",
    async (code) => {
      auth.exchange.mockResolvedValue({ data: { session: null }, error: { code, status: 400 } });
      const result = await follow({ code: "fixture-code" });
      expect(result.pathname).toBe("/login");
      expect(result.searchParams.get("mode")).toBe("password");
      expect(loginInviteDestination(null, result.searchParams.get("next")!)).toBe(destination);
      const notice = emailReturnMessage(result.searchParams.get("email_return"));
      expect(notice).toContain("密码登录");
      expect(notice).not.toContain("过期");
    },
  );

  it("does not treat an empty session as a successful login", async () => {
    auth.exchange.mockResolvedValue({ data: { session: null }, error: null });
    expect((await follow({ code: "fixture-code" })).searchParams.get("email_return")).toBe("password");
  });

  it("handles previously used links without submitting a second code or echoing provider errors", async () => {
    const result = await follow({ error: "access_denied", error_code: "otp_expired", error_description: "private-data" });
    expect(auth.exchange).not.toHaveBeenCalled();
    expect(result.href).not.toContain("private-data");
    expect(emailReturnMessage(result.searchParams.get("email_return"))).toContain("过期或已使用");
    expect(result.searchParams.get("next")).toBe(destination);
  });

  it("handles network problems separately and ignores external destinations", async () => {
    auth.exchange.mockRejectedValueOnce(new Error("connection lost"));
    const result = await follow({ code: "fixture-code" }, "//outside.example.test");
    expect(result.searchParams.get("email_return")).toBe("unavailable");
    expect(result.searchParams.get("next")).toBe("/");
    auth.exchange.mockResolvedValueOnce({ error: { status: 503 } });
    expect((await follow({ code: "fixture-code" })).searchParams.get("email_return")).toBe("unavailable");
  });

  it("never claims an unverified or missing code is valid", async () => {
    expect((await follow({})).searchParams.get("email_return")).toBe("password");
    auth.configured = false;
    expect((await follow({ code: "fixture-code" })).searchParams.get("email_return")).toBe("unavailable");
    expect(auth.exchange).not.toHaveBeenCalled();
    expect(emailReturnMessage("arbitrary")).toBeNull();
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { mailRetrySeconds, requestLoginCode } from "./email-login";
import { verificationDestination } from "./login-flow";

describe("existing-account email login", () => {
  it.each(["/tablet/counter", "/invite/accept?token=" + "b".repeat(43)])("keeps %s through a code request", async (next) => {
    const redirect = "https://qa.invalid/auth/verify?next=" + encodeURIComponent(next);
    const signInWithOtp = vi.fn().mockResolvedValue({ error: null });
    expect(await requestLoginCode({ signInWithOtp }, "alice@example.invalid", redirect)).toBeNull();
    expect(signInWithOtp).toHaveBeenCalledExactlyOnceWith({
      email: "alice@example.invalid", options: { shouldCreateUser: false, emailRedirectTo: redirect },
    });
    expect(verificationDestination(undefined, redirect)).toEqual(next);
  });

  it("does not create new accounts or disclose unknown emails and reports throttling", async () => {
    const signInWithOtp = vi.fn().mockResolvedValueOnce({ error: { code: "user_not_found" } })
      .mockResolvedValueOnce({ error: { status: 429 } });
    const send = () => requestLoginCode({ signInWithOtp }, "alice@example.invalid", "https://qa.invalid/auth/verify");
    expect(await send()).toBeNull();
    expect(await send()).toEqual({ status: 429 });
    expect(signInWithOtp.mock.calls[0][0].options.shouldCreateUser).toBe(false);
  });

  it("recomputes the cooldown after tablet sleep", () => {
    expect(mailRetrySeconds(60000, 0)).toBe(60);
    expect(mailRetrySeconds(60000, 59600)).toBe(1);
    expect(mailRetrySeconds(60000, 86000)).toBe(0);
  });

  it("sends one OTP and a scanner-safe link in the same message", () => {
    const html = readFileSync("supabase/templates/magic-link.html", "utf8");
    expect(html.match(/{{ \.Token }}/g)).toHaveLength(1);
    expect(html).toContain("/auth/verify?token_hash={{ .TokenHash }}");
    expect(html).not.toContain("ConfirmationURL");
  });
});

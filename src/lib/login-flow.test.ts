import { describe, expect, it } from "vitest";
import { parseEmailOtp, signupOtpError, verificationDestination, inviteLoginHref, pastedInvitePath, authMessage, loginHref, loginInviteDestination, safeLoginDestination } from "./login-flow";

describe("shared Web and iPad login routes", () => {
  it("returns users to the requested workspace, tablet lane or invite", () => {
    expect(safeLoginDestination("/inventory?lane=green")).toBe("/inventory?lane=green");
    expect(safeLoginDestination("/invite/accept?token=example")).toBe("/invite/accept?token=example");
    const url = new URL(loginHref("/tablet/inventory?lane=green", "magic"), "https://work.example");
    expect(url.searchParams.get("next")).toBe("/tablet/inventory?lane=green");
    expect(url.searchParams.get("mode")).toBe("magic");
  });

  it.each([
    "https://outside.example",
    "javascript:alert(1)",
    "//outside.example",
    "/\\outside.example",
    "/.//outside.example",
    "/%2foutside.example",
    "/%5coutside.example",
    "/%61uth/logout",
    "/api/studio/active",
    "/login",
    "/reset-password",
    "/%2561uth/logout",
    "/%252foutside.example",
    "/%00inventory",
    "/%0ainventory",
    "/%20inventory",
    "/API/studio/active",
    "/Auth/logout",
    "/inventory%2f..%2fauth/logout",
    "/%E0%A4%A",
  ])("falls back to the workspace for an unsafe destination %s", (value) => {
    expect(safeLoginDestination(value)).toBe("/");
  });

  it("keeps a generated invite through a login retry and ignores malformed tokens", () => {
    const token = "a".repeat(43);
    const path = `/invite/accept?token=${token}`;
    expect(loginInviteDestination(token)).toBe(path);
    expect(loginInviteDestination(null, path)).toBe(path);
    expect(loginInviteDestination("unverified")).toBeNull();
  });

  it("localizes common errors without returning provider details", () => {
    expect(authMessage("otp_expired")).toContain("过期");
    expect(authMessage("email rate limit exceeded")).toContain("频繁");
    expect(authMessage("Server trace private-identifier")).not.toContain("private-identifier");
  });
});

describe("invited users changing accounts", () => {
  const token = "b".repeat(43);
  const origin = "https://app.example.test";
  const invite = "/invite/accept?token=" + token;
  it.each(["register", "password"] as const)("keeps the invite in %s mode", (mode) => {
    const url = new URL(inviteLoginHref(token, mode), origin);
    expect(url.pathname).toBe("/login");
    expect(url.searchParams.get("mode")).toBe(mode);
    expect(loginInviteDestination(url.searchParams.get("invite"))).toBe(invite);
    expect(inviteLoginHref("bad", mode)).toBe("/login");
  });
  it("only imports a single same-origin invitation and drops unrelated parameters", () => {
    expect(pastedInvitePath(origin + invite + "&next=discard", origin)).toBe(invite);
    for (const bad of ["https://elsewhere.test" + invite, origin + invite + "&token=" + token,
      origin + "/auth/logout?token=" + token, origin + invite + "extra", "invalid"]) {
      expect(pastedInvitePath(bad, origin)).toBeNull();
    }
  });
});

describe("signup email verification with link or code", () => {
  it("validates six digits without converting leading zeroes", () => {
    expect(parseEmailOtp(" 012345 ")).toBe("012345");
    for (const invalid of ["12345", "1234567", "12 345", "1e2345", "１２３４５６", ""]) {
      expect(parseEmailOtp(invalid)).toBeNull();
    }
  });
  it("keeps a nested invitation in the provider redirect", () => {
    const invite = "/invite/accept?token=" + "b".repeat(43);
    const url = "https://app.example.test/auth/verify?next=" + encodeURIComponent(invite);
    expect(verificationDestination(undefined, url)).toBe(invite);
    expect(verificationDestination("/tablet", url)).toBe("/tablet");
    expect(new URL(loginHref(invite, "verify"), "https://app.example.test").searchParams.get("next")).toBe(invite);
  });
  it.each(["https://other.example/auth/verify?next=https://evil.example", "https://other.example/auth/verify?next=%2F%2Fevil.example", "https://other.example/wrong?next=/inventory", "not a URL", "javascript:alert(1)", "https://other.example/auth/verify?next=/auth/logout"])("rejects unsafe nested redirect: %s", (value) => {
    expect(verificationDestination(undefined, value)).toBe("/");
  });
  it("explains retry, expiry and service failure without leaking provider data", () => {
    expect(signupOtpError("otp_expired", 403)).toContain("过期");
    expect(signupOtpError("over_request_rate_limit", 429)).toContain("频繁");
    expect(signupOtpError(undefined, 503)).toContain("暂时不可用");
  });
});

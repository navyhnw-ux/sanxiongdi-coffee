import { describe, expect, it } from "vitest";
import { authMessage, loginHref, loginInviteDestination, safeLoginDestination } from "./login-flow";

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

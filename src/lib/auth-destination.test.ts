import { describe, expect, it } from "vitest";
import { safeAuthDestination } from "./auth-destination";
import { safeLoginDestination } from "./login-flow";

describe("safe auth destination", () => {
  it.each([
    "//example.com", "/\\example.com", "/\texample.com", "javascript:alert(1)",
    "/api/studio/active", "/auth/logout", "/.//outside.example",
    "/%2foutside.example", "/%5coutside.example", "/%61uth/logout",
    "/%2561uth/logout", "/%252foutside.example", "/%00inventory",
    "/API/studio/active", "/login", "/reset-password", "/%E0%A4%A",
  ])("rejects %s consistently across auth flows", (destination) => {
    expect(safeAuthDestination(destination)).toBe("/");
    expect(safeLoginDestination(destination)).toBe("/");
  });
  it.each([
    "/tablet/home?tenant=1",
    "/invite/accept?token=abc",
    "/settings/account#studio-applications",
    "/inventory?filter=green%20beans",
    "/inventory?next=%2Ftablet%2Fhome",
  ])("keeps valid destination %s unchanged", (destination) => {
    expect(safeAuthDestination(destination)).toBe(destination);
    expect(safeLoginDestination(destination)).toBe(destination);
  });
});

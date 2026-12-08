import { describe, expect, it } from "vitest";
import { safeAuthDestination } from "./auth-destination";

describe("safe auth destination", () => {
  it.each(["//example.com", "/\\example.com", "/\texample.com", "javascript:alert(1)", "/api/studio/active", "/auth/logout"])(
    "rejects %s", (destination) => expect(safeAuthDestination(destination)).toBe("/"),
  );
  it("keeps same-origin tablet and invitation paths", () => {
    expect(safeAuthDestination("/tablet/home?tenant=1")).toBe("/tablet/home?tenant=1");
    expect(safeAuthDestination("/invite/accept?token=abc")).toBe("/invite/accept?token=abc");
  });
});

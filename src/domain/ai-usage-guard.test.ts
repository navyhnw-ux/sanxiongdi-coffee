import { describe, expect, it } from "vitest";
import { canStartAiCall } from "./ai-usage-guard";

describe("ai usage guard", () => {
  it("blocks when daily budget unset", () => {
    const r = canStartAiCall(
      { maxCallsPerDay: null, maxConcurrent: 2 },
      { callsToday: 0, inFlight: 0, inflightKeys: new Set() },
      "k1",
    );
    expect(r.allowed).toBe(false);
    expect(r.reason).toMatch(/预算/);
  });

  it("dedupes concurrent identical keys", () => {
    const r = canStartAiCall(
      { maxCallsPerDay: 10, maxConcurrent: 2 },
      { callsToday: 1, inFlight: 1, inflightKeys: new Set(["k1"]) },
      "k1",
    );
    expect(r.allowed).toBe(false);
  });
});

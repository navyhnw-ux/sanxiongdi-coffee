import { describe, expect, it } from "vitest";
import {
  assertTransition,
  calculateNetIssuedGrams,
  evaluateCompleteness,
  nextBatchCode,
  validateActualInputGrams,
  validateReturnGrams,
} from "./roast-batch";

describe("roast batch state machine", () => {
  it("allows draft → ready → roasting → completed", () => {
    expect(assertTransition("draft", "ready").ok).toBe(true);
    expect(assertTransition("ready", "roasting").ok).toBe(true);
    expect(assertTransition("roasting", "completed").ok).toBe(true);
  });

  it("rejects completed → roasting", () => {
    const result = assertTransition("completed", "roasting");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("CONFLICT");
  });
});

describe("issue / return conservation", () => {
  it("nets issued minus returned", () => {
    const result = calculateNetIssuedGrams(5000, 200);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(4800);
  });

  it("blocks actual input above net issued", () => {
    const result = validateActualInputGrams(4900, 4800);
    expect(result.ok).toBe(false);
  });

  it("blocks return above remaining", () => {
    const result = validateReturnGrams(300, 500, 250);
    expect(result.ok).toBe(false);
  });
});

describe("completeness", () => {
  it("lists missing fields", () => {
    const result = evaluateCompleteness({
      hasInputs: true,
      actualInputGrams: null,
      dropOutputGrams: null,
      hasChargeEvent: false,
      hasDropEvent: false,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.complete).toBe(false);
      expect(result.value.missing.length).toBeGreaterThan(0);
    }
  });
});

describe("nextBatchCode", () => {
  it("formats RB-YYMMDD-NNN", () => {
    expect(nextBatchCode(new Date("2026-11-14T12:00:00Z"), 3)).toBe(
      "RB-261114-003",
    );
  });
});

import { describe, expect, it } from "vitest";
import {
  assertTransition,
  calculateNetIssuedGrams,
  evaluateCompleteness,
  nextBatchCode,
  validateActualInputGrams,
  validateDropNotAboveActual,
  validateFinishMassBalance,
  validateReturnGrams,
  validateReturnPreservesActualInput,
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

  it("blocks return when actual input + return would exceed issued", () => {
    // 已领 5000，已退 2800，实际投豆 4500 → 最多还能退 0
    const blocked = validateReturnPreservesActualInput(600, 5000, 2800, 4500);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.message).toMatch(/实际投豆/);
    }

    // 已领 5000，已退 0，实际投豆 4500 → 最多退 500
    const ok500 = validateReturnPreservesActualInput(500, 5000, 0, 4500);
    expect(ok500.ok).toBe(true);
    if (ok500.ok) expect(ok500.value.maxReturnGrams).toBe(500);

    const over = validateReturnPreservesActualInput(501, 5000, 0, 4500);
    expect(over.ok).toBe(false);
  });
});

describe("P1-4 finish mass balance", () => {
  it("rejects drop above actual", () => {
    expect(validateDropNotAboveActual(4800, 5000).ok).toBe(false);
    expect(
      validateFinishMassBalance({
        netIssuedGrams: 4800,
        actualInputGrams: 4800,
        dropOutputGrams: 5000,
      }).ok,
    ).toBe(false);
  });

  it("requires leftover returned before finish", () => {
    const result = validateFinishMassBalance({
      netIssuedGrams: 5000,
      actualInputGrams: 4800,
      dropOutputGrams: 4100,
      lossReason: "水分散失",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("CONFLICT");
  });

  it("requires loss reason when loss > 0", () => {
    const result = validateFinishMassBalance({
      netIssuedGrams: 4800,
      actualInputGrams: 4800,
      dropOutputGrams: 4100,
    });
    expect(result.ok).toBe(false);
  });

  it("accepts balanced finish with loss reason", () => {
    const result = validateFinishMassBalance({
      netIssuedGrams: 4800,
      actualInputGrams: 4800,
      dropOutputGrams: 4100,
      lossReason: "水分散失",
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.lossGrams).toBe(700);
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

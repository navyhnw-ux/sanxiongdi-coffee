import { describe, expect, it } from "vitest";
import {
  calculatePhaseMetrics,
  calculateRoastLossRate,
  normalizeTemperature,
} from "./roast-metrics";

describe("normalizeTemperature", () => {
  it("converts Fahrenheit correctly", () => {
    expect(normalizeTemperature(212, "F")).toBeCloseTo(100, 5);
  });
});

describe("calculateRoastLossRate", () => {
  it("computes cooled loss with stage note", () => {
    const result = calculateRoastLossRate(5000, 4180, "cooled");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.value).toBeCloseTo(16.4, 5);
      expect(result.value.notes?.[0]).toContain("冷却后");
    }
  });

  it("rejects zero green input", () => {
    const result = calculateRoastLossRate(0, 100, "drop");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INVALID_INPUT");
  });

  it("warns when output exceeds input", () => {
    const result = calculateRoastLossRate(1000, 1100, "drop");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.warnings.length).toBeGreaterThan(0);
      expect(result.value.quality).toBe("warning");
    }
  });
});

describe("calculatePhaseMetrics", () => {
  it("computes DTR when events are valid", () => {
    const result = calculatePhaseMetrics([
      { type: "charge", tSeconds: 0, source: "manual" },
      { type: "yellow", tSeconds: 272, source: "manual" },
      { type: "fcs", tSeconds: 525, source: "manual" },
      { type: "drop", tSeconds: 642, source: "manual" },
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.totalSeconds).toBe(642);
      expect(result.value.dtrPercent).toBeCloseTo((117 / 642) * 100, 5);
    }
  });

  it("rejects Yellow before TP when both present (TP ≠ Yellow)", () => {
    const result = calculatePhaseMetrics([
      { type: "charge", tSeconds: 0, source: "manual" },
      { type: "yellow", tSeconds: 40, source: "manual" },
      { type: "tp", tSeconds: 50, source: "manual" },
      { type: "drop", tSeconds: 600, source: "manual" },
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INVALID_EVENT_ORDER");
  });

  it("fails on invalid event order", () => {
    const result = calculatePhaseMetrics([
      { type: "charge", tSeconds: 10, source: "manual" },
      { type: "drop", tSeconds: 5, source: "manual" },
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INVALID_EVENT_ORDER");
  });
});

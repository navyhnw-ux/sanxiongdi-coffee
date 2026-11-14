import { describe, expect, it } from "vitest";
import { DEFAULT_ROR_CONFIG, calculateRoR } from "./ror";
import type { RoastSample } from "./types";

function makeSamples(
  values: Array<{ t: number; bt: number | null }>,
): RoastSample[] {
  return values.map((v, i) => ({
    tSeconds: v.t,
    btC: v.bt,
    etC: null,
    sourceRow: i + 1,
    qualityFlags: v.bt === null ? ["missing_bt"] : [],
  }));
}

describe("calculateRoR", () => {
  it("returns null for insufficient window coverage instead of zero", () => {
    const samples = makeSamples([
      { t: 0, bt: 100 },
      { t: 1, bt: 101 },
      { t: 2, bt: 102 },
    ]);
    const result = calculateRoR(samples, DEFAULT_ROR_CONFIG);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INSUFFICIENT_DATA");
  });

  it("computes positive RoR on steady rise with dense samples", () => {
    const samples = makeSamples(
      Array.from({ length: 40 }, (_, i) => ({
        t: i,
        bt: 150 + i * 0.2, // 12 °C/min
      })),
    );
    const result = calculateRoR(samples, {
      ...DEFAULT_ROR_CONFIG,
      windowSeconds: 20,
      minPoints: 5,
      minCoverageRatio: 0.7,
      maxGapSeconds: 3,
      mode: "offline_centered",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const mid = result.value.find((p) => p.tSeconds === 20);
      expect(mid?.quality).toBe("valid");
      expect(mid?.valueCPerMin).not.toBeNull();
      expect(mid?.valueCPerMin ?? 0).toBeCloseTo(12, 0);
    }
  });

  it("does not interpolate across large gaps", () => {
    // 0..19 后跳到 30..49；在 t=25 处放一点，使居中窗口同时覆盖两侧
    const early = Array.from({ length: 20 }, (_, i) => ({
      t: i,
      bt: 100 + i * 0.1,
    }));
    const bridge = { t: 25, bt: 110 };
    const late = Array.from({ length: 20 }, (_, i) => ({
      t: 30 + i,
      bt: 120 + i * 0.1,
    }));
    const result = calculateRoR(makeSamples([...early, bridge, ...late]), {
      ...DEFAULT_ROR_CONFIG,
      windowSeconds: 20,
      maxGapSeconds: 5,
      mode: "offline_centered",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const aroundGap = result.value.find((p) => p.tSeconds === 25);
      expect(aroundGap?.quality).toBe("gap");
      expect(aroundGap?.valueCPerMin).toBeNull();
    }
  });

  it("rejects non-monotonic timestamps", () => {
    const result = calculateRoR(
      makeSamples([
        { t: 0, bt: 100 },
        { t: 2, bt: 101 },
        { t: 1, bt: 102 },
        { t: 3, bt: 103 },
        { t: 4, bt: 104 },
      ]),
      DEFAULT_ROR_CONFIG,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("TIME_NOT_MONOTONIC");
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseArtisanCsv } from "./artisan-csv-parser";
import {
  DEFAULT_ROR_CONFIG,
  calculateRoR,
  suggestRoRDomain,
} from "./ror";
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

  it("fixture RoR is non-flat, mostly decreasing after TP, and within axis range", () => {
    const text = readFileSync(
      resolve(__dirname, "../../fixtures/curves/artisan-ethiopia-sidama-demo.tsv"),
      "utf8",
    );
    const parsed = parseArtisanCsv(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const ror = calculateRoR(parsed.value.samples, DEFAULT_ROR_CONFIG);
    expect(ror.ok).toBe(true);
    if (!ror.ok) return;

    // 窗口半宽过后，RoR 应已脱离冷却混入，呈高开缓降（非平台/锯齿）
    const halfWindow = DEFAULT_ROR_CONFIG.windowSeconds / 2;
    const afterTp = ror.value.filter(
      (p) => p.tSeconds >= 88 + halfWindow && p.valueCPerMin != null,
    );
    expect(afterTp.length).toBeGreaterThan(50);
    const vals = afterTp.map((p) => p.valueCPerMin!);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    expect(max).toBeLessThan(35);
    expect(min).toBeGreaterThan(0);
    // 非平坦：峰谷落差足够大
    expect(max - min).toBeGreaterThan(8);
    // 开段偏高、收段偏低
    expect(vals[0]!).toBeGreaterThan(15);
    expect(vals[vals.length - 1]!).toBeLessThan(12);

    let decreasing = 0;
    let increasing = 0;
    for (let i = 1; i < vals.length; i += 1) {
      const d = vals[i]! - vals[i - 1]!;
      if (d < -0.015) decreasing += 1;
      else if (d > 0.015) increasing += 1;
    }
    expect(decreasing).toBeGreaterThan(increasing * 5);
    expect(decreasing).toBeGreaterThan(vals.length * 0.4);

    const [dMin, dMax] = suggestRoRDomain(ror.value);
    expect(dMin).toBeGreaterThanOrEqual(-5);
    expect(dMax).toBeLessThanOrEqual(40);
    expect(dMax - dMin).toBeGreaterThanOrEqual(15);
    expect(dMin).toBeLessThanOrEqual(min);
    expect(dMax).toBeGreaterThanOrEqual(max);
  });
});

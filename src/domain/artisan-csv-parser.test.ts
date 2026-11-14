import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { looksLikeArtisanCsv, parseArtisanCsv } from "./artisan-csv-parser";
import { validateCurveSamples } from "./curve-validation";
import { calculateRoR, DEFAULT_ROR_CONFIG } from "./ror";
import { calculatePhaseMetrics } from "./roast-metrics";

const fixturePath = path.join(
  process.cwd(),
  "fixtures/curves/artisan-ethiopia-sidama-demo.tsv",
);

describe("parseArtisanCsv with demo fixture", () => {
  it("parses Artisan TSV fixture and computes RoR / phase metrics", () => {
    const text = fs.readFileSync(fixturePath, "utf8");
    expect(looksLikeArtisanCsv(text)).toBe(true);

    const parsed = parseArtisanCsv(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.parserName).toBe("artisan-csv");
    expect(parsed.value.samples.length).toBeGreaterThan(500);
    expect(parsed.value.importedEvents.some((e) => e.type === "charge")).toBe(
      true,
    );
    expect(parsed.value.importedEvents.some((e) => e.type === "drop")).toBe(
      true,
    );

    const quality = validateCurveSamples(parsed.value.samples, undefined, {
      totalSourceRows: parsed.value.totalSourceRows,
      excludedRowCount: parsed.value.excludedRowCount,
      exclusionReasons: parsed.value.exclusionReasons,
    });
    expect(quality.ok).toBe(true);
    if (quality.ok) {
      expect(quality.value.samplingIntervalMedianSeconds).toBeCloseTo(1, 0);
    }

    const ror = calculateRoR(parsed.value.samples, {
      ...DEFAULT_ROR_CONFIG,
      windowSeconds: 30,
      mode: "offline_centered",
    });
    expect(ror.ok).toBe(true);
    if (ror.ok) {
      const valid = ror.value.filter((p) => p.quality === "valid");
      expect(valid.length).toBeGreaterThan(100);
      expect(valid.some((p) => p.valueCPerMin !== null)).toBe(true);
    }

    const phases = calculatePhaseMetrics(parsed.value.importedEvents);
    expect(phases.ok).toBe(true);
    if (phases.ok) {
      expect(phases.value.totalSeconds).toBe(642);
      expect(phases.value.dtrPercent).not.toBeNull();
    }
  });

  it("rejects non-artisan garbage", () => {
    const result = parseArtisanCsv("hello,world\n1,2\n");
    expect(result.ok).toBe(false);
  });
});

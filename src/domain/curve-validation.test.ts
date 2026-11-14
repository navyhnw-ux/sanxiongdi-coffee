import { describe, expect, it } from "vitest";
import { validateCurveSamples } from "./curve-validation";
import type { RoastSample } from "./types";

function sample(
  t: number,
  bt: number | null,
  flags: RoastSample["qualityFlags"] = [],
): RoastSample {
  return { tSeconds: t, btC: bt, etC: bt, sourceRow: t + 1, qualityFlags: flags };
}

describe("validateCurveSamples", () => {
  it("flags large gaps and suspected spikes without dropping points", () => {
    const samples = [
      sample(0, 100),
      sample(1, 101),
      sample(2, 102),
      sample(20, 103), // large gap
      sample(21, 160), // spike
    ];
    const result = validateCurveSamples(samples);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.hasLargeGaps).toBe(true);
    expect(result.value.validSampleCount).toBe(5);
    expect(result.value.flagCounts.large_time_gap).toBeGreaterThan(0);
    expect(result.value.flagCounts.suspected_spike).toBeGreaterThan(0);
    expect(samples[3]?.qualityFlags).toContain("large_time_gap");
  });
});

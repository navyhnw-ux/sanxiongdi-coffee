import { describe, expect, it } from "vitest";
import {
  assertDistinctBatches,
  validateSinglePrimaryVariable,
} from "./experiment";

describe("experiment domain", () => {
  it("allows exactly one changed primary variable", () => {
    const okOne = validateSinglePrimaryVariable([
      { name: "charge_temp", controlValue: "200", treatmentValue: "205", unit: "°C" },
      { name: "batch_size", controlValue: "5", treatmentValue: "5", unit: "kg" },
    ]);
    expect(okOne.ok).toBe(true);
    if (okOne.ok) expect(okOne.value.name).toBe("charge_temp");
  });

  it("rejects zero or multiple changes", () => {
    expect(
      validateSinglePrimaryVariable([
        { name: "a", controlValue: "1", treatmentValue: "1" },
      ]).ok,
    ).toBe(false);
    expect(
      validateSinglePrimaryVariable([
        { name: "a", controlValue: "1", treatmentValue: "2" },
        { name: "b", controlValue: "3", treatmentValue: "4" },
      ]).ok,
    ).toBe(false);
  });

  it("requires distinct batches", () => {
    expect(assertDistinctBatches("a", "a").ok).toBe(false);
    expect(assertDistinctBatches("a", "b").ok).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import {
  DEFAULT_CUPPING_ATTRIBUTES,
  canApplyRoastedQualityChange,
  qualityStatusFromDecision,
  validateCuppingScores,
} from "./cupping";

describe("cupping domain", () => {
  it("sums valid scores", () => {
    const result = validateCuppingScores(DEFAULT_CUPPING_ATTRIBUTES, [
      { attributeKey: "flavor", score: 8 },
      { attributeKey: "acidity", score: 7.25 },
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.total).toBe(15.25);
  });

  it("rejects out-of-range and bad step", () => {
    expect(
      validateCuppingScores(DEFAULT_CUPPING_ATTRIBUTES, [
        { attributeKey: "flavor", score: 11 },
      ]).ok,
    ).toBe(false);
    expect(
      validateCuppingScores(DEFAULT_CUPPING_ATTRIBUTES, [
        { attributeKey: "flavor", score: 7.1 },
      ]).ok,
    ).toBe(false);
  });

  it("maps decision to quality and requires confirm to apply", () => {
    expect(qualityStatusFromDecision("released")).toBe("released");
    expect(qualityStatusFromDecision("keep_pending")).toBeNull();
    expect(
      canApplyRoastedQualityChange({
        from: "pending",
        to: "released",
        confirmInventoryQualityChange: false,
      }).ok,
    ).toBe(false);
    expect(
      canApplyRoastedQualityChange({
        from: "pending",
        to: "released",
        confirmInventoryQualityChange: true,
      }).ok,
    ).toBe(true);
  });
});

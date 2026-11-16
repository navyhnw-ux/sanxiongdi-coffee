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

  it("maps decision to quality and requires confirm + cupping to release", () => {
    expect(qualityStatusFromDecision("released")).toBe("released");
    expect(qualityStatusFromDecision("keep_pending")).toBeNull();
    expect(
      canApplyRoastedQualityChange({
        from: "pending",
        to: "released",
        confirmInventoryQualityChange: false,
        cuppingComplete: true,
      }).ok,
    ).toBe(false);
    expect(
      canApplyRoastedQualityChange({
        from: "pending",
        to: "released",
        confirmInventoryQualityChange: true,
        cuppingComplete: false,
      }).ok,
    ).toBe(false);
    const blocked = canApplyRoastedQualityChange({
      from: "pending",
      to: "released",
      confirmInventoryQualityChange: true,
      cuppingComplete: false,
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.code).toBe("QUALITY_BLOCKED");
      expect(blocked.error.message).toMatch(/杯测未完成/);
    }
    expect(
      canApplyRoastedQualityChange({
        from: "pending",
        to: "released",
        confirmInventoryQualityChange: true,
        cuppingComplete: true,
      }).ok,
    ).toBe(true);
    expect(
      canApplyRoastedQualityChange({
        from: "pending",
        to: "quarantined",
        confirmInventoryQualityChange: true,
        cuppingComplete: false,
      }).ok,
    ).toBe(true);
  });
});

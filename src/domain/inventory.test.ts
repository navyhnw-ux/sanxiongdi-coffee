import { describe, expect, it } from "vitest";
import {
  calculateAvailableQty,
  validateQualityLayers,
  validateReservation,
} from "./inventory";

describe("calculateAvailableQty", () => {
  it("returns released minus reserved", () => {
    const result = calculateAvailableQty(14000, 1500);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(12500);
  });

  it("rejects reserved above released", () => {
    const result = calculateAvailableQty(1000, 1200);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INSUFFICIENT_STOCK");
  });
});

describe("validateReservation", () => {
  it("blocks non-released quality", () => {
    const result = validateReservation(100, 500, "quarantined");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("QUALITY_BLOCKED");
  });

  it("allows released within available", () => {
    expect(validateReservation(100, 500, "released").ok).toBe(true);
  });
});

describe("validateQualityLayers", () => {
  it("rejects layers exceeding on-hand", () => {
    const result = validateQualityLayers({
      onHandGrams: 1000,
      releasedQty: 800,
      pendingQty: 300,
      quarantinedQty: 0,
      rejectedQty: 0,
    });
    expect(result.ok).toBe(false);
  });
});

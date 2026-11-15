import { describe, expect, it } from "vitest";
import {
  allocateUnitCostToGoodOutput,
  assertRecipeVersionMutable,
  calculateBlendIngredientPlan,
  calculatePackagingRequirement,
  calculatePostRoastBlendCost,
  validateRatioSum,
} from "./recipe";

describe("recipe domain", () => {
  it("validates ratio sum within tolerance", () => {
    expect(
      validateRatioSum([
        { targetRatioBps: 6000, name: "A" },
        { targetRatioBps: 4000, name: "B" },
      ]).ok,
    ).toBe(true);
    expect(
      validateRatioSum([
        { targetRatioBps: 7000, name: "A" },
        { targetRatioBps: 4000, name: "B" },
      ]).ok,
    ).toBe(false);
  });

  it("plans blend grams with remainder on last line", () => {
    const plan = calculateBlendIngredientPlan(1000, [
      { lineNo: 1, name: "A", targetRatioBps: 3333, ingredientKind: "roasted_lot" },
      { lineNo: 2, name: "B", targetRatioBps: 3333, ingredientKind: "roasted_lot" },
      { lineNo: 3, name: "C", targetRatioBps: 3334, ingredientKind: "roasted_lot" },
    ]);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const sum = plan.value.reduce((a, l) => a + l.plannedGrams, 0);
    expect(sum).toBe(1000);
  });

  it("computes post-roast blend cost", () => {
    const cost = calculatePostRoastBlendCost([
      { quantityGrams: 600, unitCostPerGramMinor: 10 },
      { quantityGrams: 400, unitCostPerGramMinor: 20 },
    ]);
    expect(cost.ok).toBe(true);
    if (!cost.ok) return;
    expect(cost.value.totalCostMinor).toBe(14000);
    expect(cost.value.unitCostPerGramMinor).toBe(14);
  });

  it("calculates packaging requirement with allowed loss listed separately", () => {
    const req = calculatePackagingRequirement(10, {
      netWeightGrams: 227,
      allowedLossBps: 100,
      materials: [{ materialCode: "BAG-227", quantityPerBag: 1, unit: "pcs" }],
    });
    expect(req.ok).toBe(true);
    if (!req.ok) return;
    expect(req.value.coffeeGramsNeeded).toBe(2270);
    expect(req.value.allowedLossGrams).toBe(22);
    expect(req.value.materials[0]?.quantityNeeded).toBe(10);
  });

  it("blocks mutating published referenced versions", () => {
    expect(
      assertRecipeVersionMutable({
        status: "published",
        productionReferenceCount: 1,
      }).ok,
    ).toBe(false);
    expect(
      assertRecipeVersionMutable({
        status: "draft",
        productionReferenceCount: 0,
      }).ok,
    ).toBe(true);
  });

  it("allocates unit cost by good output only", () => {
    const u = allocateUnitCostToGoodOutput({
      totalCostMinor: 10000,
      goodOutputGrams: 500,
    });
    expect(u.ok).toBe(true);
    if (u.ok) expect(u.value.unitCostPerGramMinor).toBe(20);
  });
});

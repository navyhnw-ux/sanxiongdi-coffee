import { describe, expect, it } from "vitest";
import {
  computeFinishedReconciliationLine,
  reconciliationToCsv,
  summarizeFinishedReconciliation,
} from "./finished-reconciliation";

describe("finished-reconciliation", () => {
  it("期望在库 = 产出 − 出库 + 退货，差异可检出", () => {
    const line = computeFinishedReconciliationLine({
      finishedLotId: "f1",
      lotCode: "FG-1",
      inputGrams: 5000,
      outputBags: 20,
      lossGrams: 100,
      onHandBags: 12,
      shippedBags: 10,
      returnedBags: 1,
    });
    expect(line.expectedOnHandBags).toBe(11);
    expect(line.varianceBags).toBe(1);
    expect(line.hasVariance).toBe(true);
  });

  it("汇总差异行数与 CSV 导出", () => {
    const summary = summarizeFinishedReconciliation([
      {
        finishedLotId: "f1",
        lotCode: "FG-1",
        skuCode: "SKU-A",
        inputGrams: 1000,
        outputBags: 5,
        lossGrams: 0,
        onHandBags: 5,
        shippedBags: 0,
        returnedBags: 0,
      },
      {
        finishedLotId: "f2",
        lotCode: "FG-2",
        inputGrams: 2000,
        outputBags: 8,
        lossGrams: 50,
        onHandBags: 6,
        shippedBags: 3,
        returnedBags: 0,
      },
    ]);
    expect(summary.varianceLineCount).toBe(1);
    expect(summary.totalVarianceBags).toBe(1);
    const csv = reconciliationToCsv(summary);
    expect(csv).toContain("lotCode,skuCode");
    expect(csv).toContain("FG-2");
    expect(csv.split("\n")).toHaveLength(3);
  });
});

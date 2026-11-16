/**
 * P1-5：成品对账 — 投入 / 产出 / 损耗 / 库存差异（纯函数）
 */

export type ReconciliationLineInput = {
  finishedLotId: string;
  lotCode: string;
  skuCode?: string | null;
  /** 生产投入克（折算袋前） */
  inputGrams: number;
  /** 合格产出袋 */
  outputBags: number;
  /** 损耗克 */
  lossGrams: number;
  /** 当前在库袋 */
  onHandBags: number;
  /** 流水累计出库袋 */
  shippedBags: number;
  /** 流水累计退货入袋 */
  returnedBags: number;
};

export type ReconciliationLine = ReconciliationLineInput & {
  /** 期望在库 = 产出 − 出库 + 退货 */
  expectedOnHandBags: number;
  varianceBags: number;
  hasVariance: boolean;
};

export type ReconciliationSummary = {
  lines: ReconciliationLine[];
  totalOutputBags: number;
  totalOnHandBags: number;
  totalVarianceBags: number;
  varianceLineCount: number;
};

export function computeFinishedReconciliationLine(
  input: ReconciliationLineInput,
): ReconciliationLine {
  const expectedOnHandBags =
    input.outputBags - input.shippedBags + input.returnedBags;
  const varianceBags = input.onHandBags - expectedOnHandBags;
  return {
    ...input,
    expectedOnHandBags,
    varianceBags,
    hasVariance: varianceBags !== 0,
  };
}

export function summarizeFinishedReconciliation(
  inputs: ReconciliationLineInput[],
): ReconciliationSummary {
  const lines = inputs.map(computeFinishedReconciliationLine);
  return {
    lines,
    totalOutputBags: lines.reduce((s, l) => s + l.outputBags, 0),
    totalOnHandBags: lines.reduce((s, l) => s + l.onHandBags, 0),
    totalVarianceBags: lines.reduce((s, l) => s + l.varianceBags, 0),
    varianceLineCount: lines.filter((l) => l.hasVariance).length,
  };
}

/** CSV 导出（UTF-8，逗号分隔） */
export function reconciliationToCsv(summary: ReconciliationSummary): string {
  const header = [
    "lotCode",
    "skuCode",
    "inputGrams",
    "outputBags",
    "lossGrams",
    "onHandBags",
    "shippedBags",
    "returnedBags",
    "expectedOnHandBags",
    "varianceBags",
  ].join(",");
  const rows = summary.lines.map((l) =>
    [
      csvEscape(l.lotCode),
      csvEscape(l.skuCode ?? ""),
      l.inputGrams,
      l.outputBags,
      l.lossGrams,
      l.onHandBags,
      l.shippedBags,
      l.returnedBags,
      l.expectedOnHandBags,
      l.varianceBags,
    ].join(","),
  );
  return [header, ...rows].join("\n");
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

import { withStudioDb } from "@/db/runtime";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricValue } from "@/components/ui/metric";
import { Toolbar } from "@/components/ui/toolbar";
import { ReconciliationExportButton } from "@/components/inventory/reconciliation-export-button";
import { buildFinishedReconciliation } from "@/services/reconciliation-service";

export const runtime = "nodejs";

export default async function FinishedReconciliationPage() {
  return withStudioDb(async (db, ownerId) => {
    const summary = buildFinishedReconciliation(db, ownerId);

    return (
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar
          title="成品对账"
          description="对照投入、产出、损耗与在库袋数；差异行用预警色标出。可导出 CSV。"
        >
          <ReconciliationExportButton />
        </Toolbar>

        <div className="grid grid-cols-2 gap-3 border border-border p-3 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">产出袋合计</p>
            <MetricValue className="text-lg">{summary.totalOutputBags}</MetricValue>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">在库袋合计</p>
            <MetricValue className="text-lg">{summary.totalOnHandBags}</MetricValue>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">差异袋合计</p>
            <MetricValue
              className={`text-lg ${summary.totalVarianceBags !== 0 ? "text-status-warn" : "text-status-pass"}`}
            >
              {summary.totalVarianceBags}
            </MetricValue>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">差异批次数</p>
            <MetricValue className="text-lg">
              {summary.varianceLineCount}
            </MetricValue>
          </div>
        </div>

        {summary.lines.length === 0 ? (
          <EmptyState
            title="暂无成品 Lot"
            description="完成包装生产后，这里会列出对账行。"
          />
        ) : (
          <div className="overflow-x-auto border border-border">
            <table className="w-full min-w-[40rem] border-collapse text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">批次</th>
                  <th className="px-3 py-2 font-medium">SKU</th>
                  <th className="px-3 py-2 font-medium text-right">投入 g</th>
                  <th className="px-3 py-2 font-medium text-right">产出袋</th>
                  <th className="px-3 py-2 font-medium text-right">损耗 g</th>
                  <th className="px-3 py-2 font-medium text-right">在库</th>
                  <th className="px-3 py-2 font-medium text-right">期望</th>
                  <th className="px-3 py-2 font-medium text-right">差异</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {summary.lines.map((line) => (
                  <tr
                    key={line.finishedLotId}
                    className={
                      line.hasVariance ? "bg-status-warn/10" : undefined
                    }
                  >
                    <td className="px-3 py-2.5 font-medium tabular-nums">
                      {line.lotCode}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      {line.skuCode ?? "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {line.inputGrams}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {line.outputBags}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {line.lossGrams}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {line.onHandBags}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {line.expectedOnHandBags}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right tabular-nums font-medium ${
                        line.hasVariance
                          ? "text-status-warn"
                          : "text-status-pass"
                      }`}
                    >
                      {line.varianceBags}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  });
}

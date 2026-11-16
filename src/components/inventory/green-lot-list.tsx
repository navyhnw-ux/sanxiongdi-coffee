import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricValue } from "@/components/ui/metric";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import { withStudioDb } from "@/db/runtime";
import { listGreenLotsWithBalances } from "@/services/catalog-service";
import { formatWeightGrams } from "@/lib/format";
import { availableFromBalances, primaryQualityLabel } from "@/lib/lot-view";
import { cn } from "@/lib/utils";

export async function GreenLotList() {
  return withStudioDb(async (db, ownerId) => {
    const lots = listGreenLotsWithBalances(db, ownerId);

    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-5 md:px-6">
        <Toolbar
          title="生豆库存"
          description="实物、质量状态与预留分开展示；可用量 = 已放行 − 预留。"
        >
          <Link
            href="/inventory/receipts/new"
            className={cn(
              buttonVariants({ size: "lg" }),
              "min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover",
            )}
          >
            生豆入库
          </Link>
          <Link
            href="/inventory/movements"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11")}
          >
            库存流水
          </Link>
        </Toolbar>

        {lots.length === 0 ? (
          <EmptyState
            title="还没有生豆批次"
            description="先入库过账：登记供应商、档案、批次后才会出现真实库存。"
            action={
              <Link
                href="/inventory/receipts/new"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "mt-2 min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover",
                )}
              >
                去入库
              </Link>
            }
          />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-hidden border border-border md:block">
              <table className="w-full border-collapse text-sm">
                <thead className="bg-bg-subtle text-left text-xs text-text-tertiary">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">档案 / 批次</th>
                    <th className="px-3 py-2.5 font-medium">质量</th>
                    <th className="px-3 py-2.5 font-medium">在库</th>
                    <th className="px-3 py-2.5 font-medium">预留</th>
                    <th className="px-3 py-2.5 font-medium">可用</th>
                  </tr>
                </thead>
                <tbody>
                  {lots.map((lot) => {
                    const { agg, available } = availableFromBalances(lot.balances);
                    const quality = primaryQualityLabel(lot);
                    return (
                      <tr key={lot.id} className="border-t border-border hover:bg-bg-subtle/80">
                        <td className="px-3 py-3">
                          <Link
                            href={`/inventory/green-lots/${lot.id}`}
                            className="font-medium text-foreground hover:underline"
                          >
                            {lot.profileName}
                          </Link>
                          <p className="mt-0.5 text-xs text-text-tertiary">
                            {lot.supplierLotCode} · {lot.supplierName}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge label={quality} />
                        </td>
                        <td className="px-3 py-3 tabular-nums">
                          {formatWeightGrams(agg.onHandGrams)}
                        </td>
                        <td className="px-3 py-3 tabular-nums">
                          {formatWeightGrams(agg.reservedQty)}
                        </td>
                        <td className="px-3 py-3">
                          <MetricValue className="text-sm">
                            {available.ok ? formatWeightGrams(available.value) : "—"}
                          </MetricValue>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile list */}
            <ul className="divide-y divide-border border border-border md:hidden">
              {lots.map((lot) => {
                const { agg, available } = availableFromBalances(lot.balances);
                const quality = primaryQualityLabel(lot);
                return (
                  <li key={lot.id}>
                    <Link
                      href={`/inventory/green-lots/${lot.id}`}
                      className="flex flex-col gap-3 px-3 py-4 hover:bg-bg-subtle"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">
                            {lot.profileName}
                          </p>
                          <p className="truncate text-xs text-text-tertiary">
                            {lot.supplierLotCode} · {lot.supplierName}
                          </p>
                        </div>
                        <StatusBadge label={quality} />
                      </div>
                      <dl className="grid grid-cols-3 gap-2 text-center text-xs">
                        <div>
                          <dt className="text-text-tertiary">在库</dt>
                          <dd className="mt-0.5 tabular-nums text-foreground">
                            {formatWeightGrams(agg.onHandGrams)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-tertiary">预留</dt>
                          <dd className="mt-0.5 tabular-nums text-foreground">
                            {formatWeightGrams(agg.reservedQty)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-text-tertiary">可用</dt>
                          <dd className="mt-0.5">
                            <MetricValue className="text-sm">
                              {available.ok
                                ? formatWeightGrams(available.value)
                                : "—"}
                            </MetricValue>
                          </dd>
                        </div>
                      </dl>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    );
  });
}

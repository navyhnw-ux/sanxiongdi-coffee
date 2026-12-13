import Link from "next/link";
import type { GreenLotListItem } from "@/domain/catalog";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import { withStudioDb } from "@/db/runtime";
import { listGreenLotsWithBalances } from "@/services/catalog-service";
import { formatWeightGrams } from "@/lib/format";
import { availableFromBalances, primaryQualityLabel } from "@/lib/lot-view";
import { cn } from "@/lib/utils";

function WeightCell({ grams }: { grams: number }) {
  return <span className="tabular-nums">{formatWeightGrams(grams)}</span>;
}

export function GreenLotListView({
  lots,
  linkToDetail = true,
}: {
  lots: GreenLotListItem[];
  linkToDetail?: boolean;
}) {
  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
      <Toolbar
        sectionLabel="库存管理"
        title="生豆库存"
        description="实物、质量与预留分开展示 · 可用量 = 已放行 − 预留"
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
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "min-h-11",
          )}
        >
          库存流水
        </Link>
      </Toolbar>

      {lots.length === 0 ? (
        <EmptyState
          title="还没有生豆批次"
          description="先入库过账：登记供应商、档案与批次后会出现在这里。"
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
          <div className="hidden overflow-x-auto border border-border lg:block">
            <table className="w-full min-w-[40rem] border-collapse text-sm">
              <thead className="border-b border-border bg-bg-subtle text-left text-xs text-text-secondary">
                <tr>
                  <th className="px-3 py-2.5 font-medium">档案 / 批次</th>
                  <th className="px-3 py-2.5 font-medium">质量</th>
                  <th className="px-3 py-2.5 font-medium text-right">在库</th>
                  <th className="px-3 py-2.5 font-medium text-right">预留</th>
                  <th className="px-3 py-2.5 font-medium text-right">可用</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {lots.map((lot) => {
                  const { agg, available } = availableFromBalances(lot.balances);
                  const quality = primaryQualityLabel(lot);
                  const name = (
                    <>
                      <span className="font-medium text-foreground">
                        {lot.profileName}
                      </span>
                      <p className="mt-0.5 text-xs text-text-tertiary">
                        {lot.supplierLotCode} · {lot.supplierName}
                      </p>
                    </>
                  );
                  return (
                    <tr key={lot.id} className="hover:bg-bg-subtle/50">
                      <td className="px-3 py-1.5">
                        {linkToDetail ? (
                          <Link
                            href={`/inventory/green-lots/${lot.id}`}
                            className="inline-flex min-h-11 flex-col justify-center hover:underline"
                          >
                            {name}
                          </Link>
                        ) : (
                          <div className="flex min-h-11 flex-col justify-center">
                            {name}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge label={quality} />
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <WeightCell grams={agg.onHandGrams} />
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <WeightCell grams={agg.reservedQty} />
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium">
                        {available.ok ? (
                          <WeightCell grams={available.value} />
                        ) : (
                          <span className="text-text-tertiary">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-border border border-border lg:hidden">
            {lots.map((lot) => {
              const { agg, available } = availableFromBalances(lot.balances);
              const quality = primaryQualityLabel(lot);
              const body = (
                <>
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
                  <dl className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <dt className="text-text-tertiary">在库</dt>
                      <dd className="mt-0.5">
                        <WeightCell grams={agg.onHandGrams} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-text-tertiary">预留</dt>
                      <dd className="mt-0.5">
                        <WeightCell grams={agg.reservedQty} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-text-tertiary">可用</dt>
                      <dd className="mt-0.5 font-medium">
                        {available.ok ? (
                          <WeightCell grams={available.value} />
                        ) : (
                          "—"
                        )}
                      </dd>
                    </div>
                  </dl>
                </>
              );
              return (
                <li key={lot.id}>
                  {linkToDetail ? (
                    <Link
                      href={`/inventory/green-lots/${lot.id}`}
                      className="flex min-h-14 flex-col justify-center gap-2 px-3 py-3 hover:bg-bg-subtle"
                    >
                      {body}
                    </Link>
                  ) : (
                    <div className="flex min-h-14 flex-col justify-center gap-2 px-3 py-3">
                      {body}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

export async function GreenLotList() {
  return withStudioDb(async (db, ownerId) => {
    const lots = listGreenLotsWithBalances(db, ownerId);
    return <GreenLotListView lots={lots} />;
  }, { readScope: "greenInventory" });
}

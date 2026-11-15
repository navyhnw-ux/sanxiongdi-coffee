import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { MetricValue } from "@/components/ui/metric";
import { StatusBadge } from "@/components/ui/status-badge";
import { withStudioDb } from "@/db/runtime";
import { listGreenLotsWithBalances } from "@/services/catalog-service";
import { formatWeightGrams } from "@/lib/format";
import { availableFromBalances, primaryQualityLabel } from "@/lib/lot-view";
import { cn } from "@/lib/utils";

export async function GreenLotList() {
  return withStudioDb(async (db, ownerId) => {
    const lots = listGreenLotsWithBalances(db, ownerId);

    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <div className="animate-fade-up flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="font-display text-3xl tracking-tight text-brand-ink">
              生豆库存
            </h1>
            <p className="text-sm text-muted-foreground">
              实物、质量状态与预留分开展示；可用量 = 已放行 −
              预留。数据来自库存流水投影。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/inventory/receipts/new"
              className={cn(buttonVariants({ size: "lg" }), "min-h-11")}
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
          </div>
        </div>

        {lots.length === 0 ? (
          <section className="animate-fade-up-delay-1 flex flex-col items-center gap-4 border border-dashed border-border px-6 py-8 text-center">
            <div className="space-y-1">
              <p className="text-sm text-foreground">还没有生豆 Lot</p>
              <p className="text-sm text-muted-foreground">
                先入库过账：登记供应商、档案、批次后才会出现真实库存。
              </p>
            </div>
            <Link
              href="/inventory/receipts/new"
              className={cn(buttonVariants({ size: "lg" }), "min-h-11")}
            >
              去入库
            </Link>
          </section>
        ) : (
          <ul className="animate-fade-up-delay-1 divide-y divide-border border-y border-border">
            {lots.map((lot) => {
              const { agg, available } = availableFromBalances(lot.balances);
              const quality = primaryQualityLabel(lot);
              return (
                <li key={lot.id}>
                  <Link
                    href={`/inventory/green-lots/${lot.id}`}
                    className="flex flex-col gap-3 py-4 transition hover:bg-muted/40"
                  >
                    <div className="flex items-start justify-between gap-3 px-1">
                      <div className="min-w-0 space-y-1">
                        <p className="truncate font-medium text-foreground">
                          {lot.profileName}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          供应商批次：{lot.supplierLotCode} · {lot.supplierName}
                        </p>
                      </div>
                      <StatusBadge label={quality} />
                    </div>
                    <dl className="grid grid-cols-3 gap-2 px-1 text-center text-xs">
                      <Stat
                        label="在库"
                        value={formatWeightGrams(agg.onHandGrams)}
                      />
                      <Stat
                        label="预留"
                        value={formatWeightGrams(agg.reservedQty)}
                      />
                      <Stat
                        label="可用"
                        value={
                          available.ok
                            ? formatWeightGrams(available.value)
                            : "—"
                        }
                        emphasize
                      />
                    </dl>
                    <p className="px-1 text-xs text-muted-foreground">
                      {lot.processMethod ?? "处理法未知"}
                      {lot.variety ? ` · ${lot.variety}` : ""}
                      {lot.moisturePercent !== null
                        ? ` · 水分 ${lot.moisturePercent}%${lot.moistureMethod ? `（${lot.moistureMethod}）` : ""}`
                        : " · 水分未知"}
                      {" · 待检 "}
                      <MetricValue size="sm" className="text-muted-foreground">
                        {formatWeightGrams(agg.pendingQty)}
                      </MetricValue>
                      {" / 已放行 "}
                      <MetricValue size="sm" className="text-muted-foreground">
                        {formatWeightGrams(agg.releasedQty)}
                      </MetricValue>
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );

  });
}

function Stat({
  label,
  value,
  emphasize,
}: {
  label: string;
  value: string;
  emphasize?: boolean;
}) {
  return (
    <div className="border border-border px-2 py-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1">
        <MetricValue
          size="sm"
          className={emphasize ? "text-brand-primary" : undefined}
        >
          {value}
        </MetricValue>
      </dd>
    </div>
  );
}

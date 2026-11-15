import Link from "next/link";
import type { RoastBatch } from "@/domain/catalog";
import { StatusBadge } from "@/components/ui/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { MetricValue } from "@/components/ui/metric";
import { formatTimeZh, formatWeightGrams } from "@/lib/format";
import { ROAST_STATUS_LABEL, roastStatusTone } from "@/lib/roast-labels";
import { cn } from "@/lib/utils";

export function RoastBatchList({ batches }: { batches: RoastBatch[] }) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 md:px-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl tracking-tight text-brand-ink md:text-3xl">
            烘焙批次
          </h1>
          <p className="text-sm text-muted-foreground">
            草稿 → 就绪 → 烘焙中 → 待补全 / 已完成。领料走库存流水，不直接改余额。
          </p>
        </div>
        <Link
          href="/production/roasts/new"
          className={cn(buttonVariants({ size: "lg" }), "min-h-11")}
        >
          新建烘焙
        </Link>
      </header>

      {batches.length === 0 ? (
        <div className="rounded-lg border border-border bg-card/40 px-4 py-10 text-center">
          <p className="text-sm text-muted-foreground">
            尚无烘焙批次。先确保生豆已放行入库，再新建并确认领料。
          </p>
          <Link
            href="/production/roasts/new"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "mt-4 inline-flex min-h-11",
            )}
          >
            开始新建
          </Link>
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {batches.map((batch) => (
            <li key={batch.id}>
              <Link
                href={`/production/roasts/${batch.id}`}
                className="flex flex-col gap-2 px-4 py-3 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium tabular-nums text-foreground">
                      {batch.batchCode}
                    </span>
                    <StatusBadge
                      label={ROAST_STATUS_LABEL[batch.status]}
                      tone={roastStatusTone(batch.status)}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {formatTimeZh(batch.createdAt)}
                    {batch.operatorName ? ` · ${batch.operatorName}` : ""}
                  </p>
                </div>
                <div className="flex items-baseline gap-4 text-sm">
                  <div className="flex flex-col items-end">
                    <span className="text-xs text-muted-foreground">计划投豆</span>
                    <MetricValue className="text-sm">
                      {batch.plannedInputGrams != null
                        ? formatWeightGrams(batch.plannedInputGrams)
                        : "—"}
                    </MetricValue>
                  </div>
                  <div className="flex flex-col items-end">
                    <span className="text-xs text-muted-foreground">实际投豆</span>
                    <MetricValue className="text-sm">
                      {batch.actualInputGrams != null
                        ? formatWeightGrams(batch.actualInputGrams)
                        : "—"}
                    </MetricValue>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

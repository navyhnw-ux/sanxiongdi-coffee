import Link from "next/link";
import type { RoastBatch } from "@/domain/catalog";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricValue } from "@/components/ui/metric";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import { formatTimeZh, formatWeightGrams } from "@/lib/format";
import { ROAST_STATUS_LABEL, roastStatusTone } from "@/lib/roast-labels";
import { cn } from "@/lib/utils";

export function RoastBatchList({ batches }: { batches: RoastBatch[] }) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-5 md:px-6">
      <Toolbar
        title="烘焙批次"
        description="草稿 → 就绪 → 烘焙中 → 待补全 / 已完成。领料走库存流水。"
      >
        <Link
          href="/production/live"
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11")}
        >
          现场模式
        </Link>
        <Link
          href="/production/roasts/new"
          className={cn(
            buttonVariants({ size: "lg" }),
            "min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover",
          )}
        >
          新建烘焙
        </Link>
      </Toolbar>

      {batches.length === 0 ? (
        <EmptyState
          title="尚无烘焙批次"
          description="先确保生豆已放行入库，再新建并确认领料。"
          action={
            <Link
              href="/production/roasts/new"
              className={cn(
                buttonVariants({ size: "lg" }),
                "mt-2 min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover",
              )}
            >
              开始新建
            </Link>
          }
        />
      ) : (
        <>
          <div className="hidden overflow-hidden border border-border md:block">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-bg-subtle text-left text-xs text-text-tertiary">
                <tr>
                  <th className="px-3 py-2.5 font-medium">批次</th>
                  <th className="px-3 py-2.5 font-medium">状态</th>
                  <th className="px-3 py-2.5 font-medium">计划投豆</th>
                  <th className="px-3 py-2.5 font-medium">实际投豆</th>
                  <th className="px-3 py-2.5 font-medium">时间</th>
                </tr>
              </thead>
              <tbody>
                {batches.map((batch) => (
                  <tr
                    key={batch.id}
                    className="border-t border-border hover:bg-bg-subtle/80"
                  >
                    <td className="px-3 py-3">
                      <Link
                        href={`/production/roasts/${batch.id}`}
                        className="font-medium tabular-nums text-foreground hover:underline"
                      >
                        {batch.batchCode}
                      </Link>
                      {batch.operatorName ? (
                        <p className="mt-0.5 text-xs text-text-tertiary">
                          {batch.operatorName}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge
                        label={ROAST_STATUS_LABEL[batch.status]}
                        tone={roastStatusTone(batch.status)}
                      />
                    </td>
                    <td className="px-3 py-3 tabular-nums">
                      {batch.plannedInputGrams != null
                        ? formatWeightGrams(batch.plannedInputGrams)
                        : "—"}
                    </td>
                    <td className="px-3 py-3">
                      <MetricValue className="text-sm">
                        {batch.actualInputGrams != null
                          ? formatWeightGrams(batch.actualInputGrams)
                          : "—"}
                      </MetricValue>
                    </td>
                    <td className="px-3 py-3 text-xs text-text-tertiary">
                      {formatTimeZh(batch.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-border border border-border md:hidden">
            {batches.map((batch) => (
              <li key={batch.id}>
                <Link
                  href={`/production/roasts/${batch.id}`}
                  className="flex flex-col gap-2 px-3 py-4 hover:bg-bg-subtle"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium tabular-nums text-foreground">
                      {batch.batchCode}
                    </span>
                    <StatusBadge
                      label={ROAST_STATUS_LABEL[batch.status]}
                      tone={roastStatusTone(batch.status)}
                    />
                  </div>
                  <p className="text-xs text-text-tertiary">
                    {formatTimeZh(batch.createdAt)}
                    {batch.operatorName ? ` · ${batch.operatorName}` : ""}
                  </p>
                  <dl className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <dt className="text-text-tertiary">计划投豆</dt>
                      <dd className="mt-0.5 tabular-nums">
                        {batch.plannedInputGrams != null
                          ? formatWeightGrams(batch.plannedInputGrams)
                          : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-text-tertiary">实际投豆</dt>
                      <dd className="mt-0.5">
                        <MetricValue className="text-sm">
                          {batch.actualInputGrams != null
                            ? formatWeightGrams(batch.actualInputGrams)
                            : "—"}
                        </MetricValue>
                      </dd>
                    </div>
                  </dl>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

import Link from "next/link";
import type { RoastBatch } from "@/domain/catalog";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusChip } from "@/components/ui/status-chip";
import { Toolbar } from "@/components/ui/toolbar";
import { formatTimeZh, formatWeightGrams } from "@/lib/format";
import { ROAST_STATUS_LABEL, roastStatusChipTone } from "@/lib/roast-labels";
import { cn } from "@/lib/utils";

function BatchStatus({ status }: { status: RoastBatch["status"] }) {
  return (
    <StatusChip
      label={ROAST_STATUS_LABEL[status]}
      tone={roastStatusChipTone(status)}
    />
  );
}

function WeightCell({ grams }: { grams: number | null }) {
  if (grams == null) {
    return <span className="text-text-tertiary">—</span>;
  }
  return (
    <span className="tabular-nums">
      {formatWeightGrams(grams)}
    </span>
  );
}

export function RoastBatchList({
  batches,
  linkToDetail = true,
}: {
  batches: RoastBatch[];
  linkToDetail?: boolean;
}) {
  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
      <Toolbar
        title="烘焙批次"
        description="草稿 → 就绪 → 烘焙中 → 待补全 / 已完成 · 领料走库存流水"
      >
        <Link
          href="/production/live"
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "min-h-11",
          )}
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
          description="先完成生豆入库并放行，再新建烘焙并确认领料。"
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
          <div className="hidden overflow-x-auto border border-border lg:block">
            <table className="w-full min-w-[40rem] border-collapse text-sm">
              <thead className="border-b border-border text-left text-xs text-text-tertiary">
                <tr>
                  <th className="px-3 py-2.5 font-medium">批次</th>
                  <th className="px-3 py-2.5 font-medium">状态</th>
                  <th className="px-3 py-2.5 font-medium text-right">计划投豆</th>
                  <th className="px-3 py-2.5 font-medium text-right">实际投豆</th>
                  <th className="px-3 py-2.5 font-medium text-right">下豆</th>
                  <th className="px-3 py-2.5 font-medium">时间</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {batches.map((batch) => (
                  <tr key={batch.id} className="hover:bg-bg-subtle/50">
                    <td className="px-3 py-1.5">
                      {linkToDetail ? (
                        <Link
                          href={`/production/roasts/${batch.id}`}
                          className="font-mono-id inline-flex min-h-11 items-center font-medium tabular-nums text-foreground hover:underline"
                        >
                          {batch.batchCode}
                        </Link>
                      ) : (
                        <span className="font-mono-id inline-flex min-h-11 items-center font-medium tabular-nums text-foreground">
                          {batch.batchCode}
                        </span>
                      )}
                      {batch.operatorName ? (
                        <p className="-mt-1 mb-1.5 text-xs text-text-tertiary">
                          {batch.operatorName}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5">
                      <BatchStatus status={batch.status} />
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <WeightCell grams={batch.plannedInputGrams} />
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <WeightCell grams={batch.actualInputGrams} />
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <WeightCell grams={batch.dropOutputGrams} />
                    </td>
                    <td className="px-3 py-2.5 text-xs tabular-nums text-text-tertiary">
                      {formatTimeZh(batch.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-border border border-border lg:hidden">
            {batches.map((batch) => {
              const body = (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-id font-medium tabular-nums text-foreground">
                      {batch.batchCode}
                    </span>
                    <BatchStatus status={batch.status} />
                  </div>
                  <p className="text-xs tabular-nums text-text-tertiary">
                    {formatTimeZh(batch.createdAt)}
                    {batch.operatorName ? ` · ${batch.operatorName}` : ""}
                  </p>
                  <dl className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <dt className="text-text-tertiary">计划</dt>
                      <dd className="mt-0.5">
                        <WeightCell grams={batch.plannedInputGrams} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-text-tertiary">实际</dt>
                      <dd className="mt-0.5">
                        <WeightCell grams={batch.actualInputGrams} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-text-tertiary">下豆</dt>
                      <dd className="mt-0.5">
                        <WeightCell grams={batch.dropOutputGrams} />
                      </dd>
                    </div>
                  </dl>
                </>
              );
              return (
                <li key={batch.id}>
                  {linkToDetail ? (
                    <Link
                      href={`/production/roasts/${batch.id}`}
                      className="flex min-h-14 flex-col justify-center gap-1.5 px-3 py-3 hover:bg-bg-subtle"
                    >
                      {body}
                    </Link>
                  ) : (
                    <div className="flex min-h-14 flex-col justify-center gap-1.5 px-3 py-3">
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

import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/form-alert";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import { listBatchesForSuggestion } from "@/services/suggestion-service";
import { ROAST_STATUS_LABEL, roastStatusTone } from "@/lib/roast-labels";
import type { RoastBatchStatus } from "@/domain/roast-batch";

export const runtime = "nodejs";

export default async function SuggestionsHubPage() {
  return withStudioDb(async (db, ownerId) => {
    const batches = listBatchesForSuggestion(db, ownerId);

    return (
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar
          title="建议引擎"
          description="同机历史检索、数据质量诊断与实验建议。结果均为「建议 / 试验」，须经真实批次与杯测评估；不自动下发、不改生产参数。"
        >
          <StatusBadge label="试验能力" tone="warning" />
        </Toolbar>

        <FormAlert tone="info" title="使用边界">
          建议依据已完成的真实批次及杯测记录，请结合现场情况评估后再采用。
        </FormAlert>

        {batches.length === 0 ? (
          <EmptyState
            title="尚无烘焙批次"
            description="请先完成烘焙与曲线导入后再运行建议。"
          />
        ) : (
          <ul className="divide-y divide-border border border-border">
            {batches.map((b) => (
              <li key={b.id}>
                <Link
                  href={`/production/suggestions/${b.id}`}
                  className="flex flex-col gap-2 px-3 py-4 transition hover:bg-bg-subtle sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium tabular-nums text-foreground">
                      {b.batchCode}
                    </span>
                    <StatusBadge
                      label={
                        ROAST_STATUS_LABEL[b.status as RoastBatchStatus] ??
                        b.status
                      }
                      tone={roastStatusTone(b.status as RoastBatchStatus)}
                    />
                    {b.hasCurve ? (
                      <StatusBadge label="有曲线" tone="ok" />
                    ) : (
                      <StatusBadge label="无曲线" tone="warning" />
                    )}
                  </div>
                  <p className="text-sm text-text-tertiary">
                    {b.machineName ?? "未指定机器"} · 打开诊断
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  });
}

import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { listBatchesForSuggestion } from "@/services/suggestion-service";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { DEMO_LABEL } from "@/data/demo";
import { ROAST_STATUS_LABEL, roastStatusTone } from "@/lib/roast-labels";
import type { RoastBatchStatus } from "@/domain/roast-batch";

export const runtime = "nodejs";

export default async function SuggestionsHubPage() {
  return withStudioDb(async (db, ownerId) => {
    const batches = listBatchesForSuggestion(db, ownerId);

    return (
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-3xl tracking-tight text-brand-ink">
              建议引擎
            </h1>
            <StatusBadge label="试验能力" tone="warning" />
          </div>
          <p className="text-sm text-muted-foreground">
            同机历史检索、数据质量诊断、候选假设与实验建议。结果均为「建议 /
            试验」，须经真实批次与杯测评估后逐步开放；本轮不自动下发、不改生产参数。
          </p>
        </header>

        <section className="rounded-lg border border-dashed border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning-foreground">
          禁止：跨机迁移温度/火力数字、固定 DTR 目标、仅凭杯测词汇推断唯一病因、自动写入下一批参数。
        </section>

        {batches.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
            尚无烘焙批次。请先完成烘焙与曲线导入后再运行建议。
          </p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {batches.map((b) => (
              <li key={b.id}>
                <Link
                  href={`/production/suggestions/${b.id}`}
                  className="flex flex-col gap-2 py-4 transition hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium tabular-nums">{b.batchCode}</span>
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
                  <p className="text-xs text-muted-foreground">
                    {b.machineName ?? "未指定机器"} · 打开诊断
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}

        <p className="text-xs text-muted-foreground">
          含演示曲线或演示杯测的批次会标{" "}
          <Badge
            variant="outline"
            className="border-warning/40 bg-warning/15 text-warning-foreground"
          >
            {DEMO_LABEL}
          </Badge>
          ；报告页生成时再标注。
        </p>
      </div>
    );

  });
}

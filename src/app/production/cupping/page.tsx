import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { listCuppingSessions } from "@/services/cupping-service";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { MetricValue } from "@/components/ui/metric";
import { DEMO_LABEL } from "@/data/demo";
import {
  QUALITY_DECISION_LABEL,
  SESSION_STATUS_LABEL,
} from "@/components/cupping/cupping-labels";
import type { CuppingQualityDecision } from "@/domain/cupping";

export const runtime = "nodejs";

export default async function CuppingPage() {
  return withStudioDb(async (db, ownerId) => {
    const rows = listCuppingSessions(db, ownerId);

    return (
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-3xl tracking-tight text-brand-ink">
              杯测
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              先记录观察，再评分；提交后可联动熟豆质量状态。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/production/cupping/new"
              className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm text-primary-foreground"
            >
              新建杯测
            </Link>
            <Link
              href="/production/compare"
              className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm"
            >
              批次比较
            </Link>
            <Link
              href="/production/experiments"
              className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm"
            >
              受控实验
            </Link>
          </div>
        </header>

        {rows.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
            尚无杯测记录。可从已完成烘焙的熟豆批次创建。
          </p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {rows.map(({ session, roastedLotCode, roastBatchCode }) => (
              <li key={session.id}>
                <Link
                  href={`/production/cupping/${session.id}`}
                  className="flex flex-col gap-2 py-4 transition hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">
                        {roastedLotCode}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {roastBatchCode}
                      </span>
                      <StatusBadge
                        label={
                          SESSION_STATUS_LABEL[session.status] ?? session.status
                        }
                      />
                      {session.isDemo ? (
                        <Badge
                          variant="outline"
                          className="border-warning/40 bg-warning/15 text-warning-foreground"
                        >
                          {DEMO_LABEL}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {session.cupperName ?? "未填评分者"}
                      {session.qualityDecision
                        ? ` · 结论 ${QUALITY_DECISION_LABEL[session.qualityDecision as CuppingQualityDecision]}`
                        : ""}
                    </p>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    合计{" "}
                    <MetricValue>
                      {session.totalScore == null
                        ? "—"
                        : session.totalScore.toFixed(2)}
                    </MetricValue>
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

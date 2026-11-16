import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { listCuppingSessions } from "@/services/cupping-service";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricValue } from "@/components/ui/metric";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import {
  QUALITY_DECISION_LABEL,
  SESSION_STATUS_LABEL,
} from "@/components/cupping/cupping-labels";
import type { CuppingQualityDecision } from "@/domain/cupping";
import { cn } from "@/lib/utils";

export const runtime = "nodejs";

export default async function CuppingPage() {
  return withStudioDb(async (db, ownerId) => {
    const rows = listCuppingSessions(db, ownerId);

    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-5 md:px-6">
        <Toolbar
          title="杯测"
          description="先记录观察，再评分；提交后可联动熟豆质量状态。"
        >
          <Link
            href="/production/cupping/new"
            className={cn(
              buttonVariants({ size: "lg" }),
              "min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover",
            )}
          >
            新建杯测
          </Link>
          <Link
            href="/production/cupping/compare"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11")}
          >
            指标比较
          </Link>
          <Link
            href="/production/experiments"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11")}
          >
            受控实验
          </Link>
        </Toolbar>

        {rows.length === 0 ? (
          <EmptyState
            title="尚无杯测记录"
            description="可从已完成烘焙的熟豆批次创建杯测会话。"
            action={
              <Link
                href="/production/cupping/new"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "mt-2 min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover",
                )}
              >
                新建杯测
              </Link>
            }
          />
        ) : (
          <ul className="divide-y divide-border border border-border">
            {rows.map(({ session, roastedLotCode, roastBatchCode }) => (
              <li key={session.id}>
                <Link
                  href={`/production/cupping/${session.id}`}
                  className="flex flex-col gap-2 px-3 py-4 transition hover:bg-bg-subtle sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">
                        {roastedLotCode}
                      </span>
                      <span className="text-sm tabular-nums text-text-tertiary">
                        {roastBatchCode}
                      </span>
                      <StatusBadge
                        label={
                          SESSION_STATUS_LABEL[session.status] ?? session.status
                        }
                      />
                      {session.isDemo ? <DemoBadge /> : null}
                    </div>
                    <p className="text-xs text-text-tertiary">
                      {session.cupperName ?? "未填评分者"}
                      {session.qualityDecision
                        ? ` · 结论 ${QUALITY_DECISION_LABEL[session.qualityDecision as CuppingQualityDecision]}`
                        : ""}
                    </p>
                  </div>
                  <p className="text-sm text-text-secondary">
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

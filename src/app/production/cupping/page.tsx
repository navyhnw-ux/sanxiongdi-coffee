import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { listCuppingSessions } from "@/services/cupping-service";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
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
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar
          title="杯测"
          description="先记录观察，再评分；提交后可联动熟豆质量状态"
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
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "min-h-11",
            )}
          >
            指标比较
          </Link>
          <Link
            href="/production/experiments"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "min-h-11",
            )}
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
          <>
            <div className="hidden overflow-x-auto border border-border lg:block">
              <table className="w-full min-w-[36rem] border-collapse text-sm">
                <thead className="border-b border-border text-left text-xs text-text-tertiary">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">熟豆 / 烘焙</th>
                    <th className="px-3 py-2.5 font-medium">状态</th>
                    <th className="px-3 py-2.5 font-medium">评分者</th>
                    <th className="px-3 py-2.5 font-medium text-right">合计</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map(({ session, roastedLotCode, roastBatchCode }) => (
                    <tr key={session.id} className="hover:bg-bg-subtle/50">
                      <td className="px-3 py-1.5">
                        <Link
                          href={`/production/cupping/${session.id}`}
                          className="inline-flex min-h-11 flex-col justify-center hover:underline"
                        >
                          <span className="font-medium">{roastedLotCode}</span>
                          <span className="text-xs tabular-nums text-text-tertiary">
                            {roastBatchCode}
                            {session.isDemo ? " · 演示" : ""}
                          </span>
                        </Link>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge
                            label={
                              SESSION_STATUS_LABEL[session.status] ??
                              session.status
                            }
                          />
                          {session.isDemo ? <DemoBadge /> : null}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-text-secondary">
                        {session.cupperName ?? "未填评分者"}
                        {session.qualityDecision
                          ? ` · ${QUALITY_DECISION_LABEL[session.qualityDecision as CuppingQualityDecision]}`
                          : ""}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-medium">
                        {session.totalScore == null
                          ? "—"
                          : session.totalScore.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-border border border-border lg:hidden">
              {rows.map(({ session, roastedLotCode, roastBatchCode }) => (
                <li key={session.id}>
                  <Link
                    href={`/production/cupping/${session.id}`}
                    className="flex min-h-14 flex-col justify-center gap-1.5 px-3 py-3 hover:bg-bg-subtle"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{roastedLotCode}</span>
                      <StatusBadge
                        label={
                          SESSION_STATUS_LABEL[session.status] ?? session.status
                        }
                      />
                      {session.isDemo ? <DemoBadge /> : null}
                    </div>
                    <p className="text-xs text-text-tertiary">
                      {roastBatchCode} · {session.cupperName ?? "未填评分者"}
                      {session.qualityDecision
                        ? ` · ${QUALITY_DECISION_LABEL[session.qualityDecision as CuppingQualityDecision]}`
                        : ""}
                    </p>
                    <p className="text-sm tabular-nums text-text-secondary">
                      合计{" "}
                      {session.totalScore == null
                        ? "—"
                        : session.totalScore.toFixed(2)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    );
  });
}

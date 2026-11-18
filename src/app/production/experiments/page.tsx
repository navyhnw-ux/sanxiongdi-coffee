import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import { listExperiments } from "@/services/experiment-service";
import {
  EXPERIMENT_STATUS_LABEL,
  experimentStatusTone,
} from "@/lib/experiment-labels";
import type { ExperimentStatus } from "@/domain/experiment";
import { PAGE_SHELL } from "@/lib/ui-shell";
import { cn } from "@/lib/utils";

export const runtime = "nodejs";

export default async function ExperimentsPage() {
  return withStudioDb(async (db, ownerId) => {
    const rows = listExperiments(db, ownerId);
    const anyDemo = rows.some(({ experiment }) => experiment.isDemo);

    return (
      <div className={PAGE_SHELL}>
        <Toolbar
          title="受控实验"
          description="一次只改一个主变量；结果须结合杯测，不输出自动控制"
        >
          {anyDemo ? <DemoBadge /> : null}
          <Link
            href="/production/experiments/new"
            className={cn(
              buttonVariants({ size: "lg" }),
              "min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover",
            )}
          >
            新建实验
          </Link>
        </Toolbar>

        {rows.length === 0 ? (
          <EmptyState
            title="尚无实验"
            description="请选择对照与实验批次后创建。"
            action={
              <Link
                href="/production/experiments/new"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover",
                )}
              >
                新建实验
              </Link>
            }
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto border border-border lg:block">
              <table className="w-full min-w-[36rem] border-collapse text-sm">
                <thead className="border-b border-border text-left text-xs text-text-tertiary">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">实验</th>
                    <th className="px-3 py-2.5 font-medium">对照 / 实验批次</th>
                    <th className="px-3 py-2.5 font-medium">主变量</th>
                    <th className="px-3 py-2.5 font-medium">状态</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map(
                    ({
                      experiment,
                      controlBatchCode,
                      treatmentBatchCode,
                    }) => (
                      <tr key={experiment.id} className="hover:bg-bg-subtle/50">
                        <td className="px-3 py-1.5">
                          <Link
                            href={`/production/experiments/${experiment.id}`}
                            className="inline-flex min-h-11 flex-col justify-center hover:underline"
                          >
                            <span className="break-words font-medium">
                              {experiment.title}
                            </span>
                            <span className="font-mono-id text-xs tabular-nums text-text-tertiary">
                              {experiment.code}
                            </span>
                          </Link>
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-text-secondary">
                          {controlBatchCode} / {treatmentBatchCode}
                        </td>
                        <td className="break-words px-3 py-2.5 text-text-secondary">
                          {experiment.primaryVariableName ?? "—"}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge
                              label={
                                EXPERIMENT_STATUS_LABEL[
                                  experiment.status as ExperimentStatus
                                ] ?? experiment.status
                              }
                              tone={experimentStatusTone(
                                experiment.status as ExperimentStatus,
                              )}
                            />
                            {experiment.isDemo ? <DemoBadge /> : null}
                          </div>
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-border border border-border lg:hidden">
              {rows.map(
                ({ experiment, controlBatchCode, treatmentBatchCode }) => (
                  <li key={experiment.id}>
                    <Link
                      href={`/production/experiments/${experiment.id}`}
                      className="flex min-h-14 flex-col justify-center gap-1.5 px-3 py-3 hover:bg-bg-subtle"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="break-words font-medium">
                          {experiment.title}
                        </span>
                        <StatusBadge
                          label={
                            EXPERIMENT_STATUS_LABEL[
                              experiment.status as ExperimentStatus
                            ] ?? experiment.status
                          }
                          tone={experimentStatusTone(
                            experiment.status as ExperimentStatus,
                          )}
                        />
                        {experiment.isDemo ? <DemoBadge /> : null}
                      </div>
                      <p className="break-words text-xs text-text-tertiary">
                        <span className="tabular-nums">{experiment.code}</span>
                        {" · "}对照 {controlBatchCode} / 实验{" "}
                        {treatmentBatchCode}
                        {experiment.primaryVariableName
                          ? ` · 主变量 ${experiment.primaryVariableName}`
                          : ""}
                      </p>
                    </Link>
                  </li>
                ),
              )}
            </ul>
          </>
        )}
      </div>
    );
  });
}

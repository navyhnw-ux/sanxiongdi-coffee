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
import { cn } from "@/lib/utils";

export const runtime = "nodejs";

export default async function ExperimentsPage() {
  return withStudioDb(async (db, ownerId) => {
    const rows = listExperiments(db, ownerId);
    const anyDemo = rows.some(({ experiment }) => experiment.isDemo);

    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
        <Toolbar
          title="受控实验"
          description="一次只改一个主变量；结果须结合杯测，不输出自动控制。"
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
          <ul className="divide-y divide-border border border-border">
            {rows.map(({ experiment, controlBatchCode, treatmentBatchCode }) => (
              <li key={experiment.id}>
                <Link
                  href={`/production/experiments/${experiment.id}`}
                  className="flex flex-col gap-2 px-3 py-4 transition hover:bg-bg-subtle sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">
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
                    <p className="text-xs text-text-tertiary">
                      <span className="tabular-nums">{experiment.code}</span>
                      {" · "}对照 {controlBatchCode} / 实验 {treatmentBatchCode}
                      {experiment.primaryVariableName
                        ? ` · 主变量 ${experiment.primaryVariableName}`
                        : ""}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  });
}

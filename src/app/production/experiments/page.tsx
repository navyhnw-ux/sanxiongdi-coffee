import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { listExperiments } from "@/services/experiment-service";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { DEMO_LABEL } from "@/data/demo";
import {
  EXPERIMENT_STATUS_LABEL,
  experimentStatusTone,
} from "@/lib/experiment-labels";
import type { ExperimentStatus } from "@/domain/experiment";

export const runtime = "nodejs";

export default async function ExperimentsPage() {
  return withStudioDb(async (db, ownerId) => {
    const rows = listExperiments(db, ownerId);

    return (
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-3xl tracking-tight text-brand-ink">
              受控实验
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              一次只改一个主变量；结果须结合杯测，不输出自动控制。
            </p>
          </div>
          <Link
            href="/production/experiments/new"
            className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm text-primary-foreground"
          >
            新建实验
          </Link>
        </header>

        {rows.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
            尚无实验。请选择对照与实验批次后创建。
          </p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {rows.map(({ experiment, controlBatchCode, treatmentBatchCode }) => (
              <li key={experiment.id}>
                <Link
                  href={`/production/experiments/${experiment.id}`}
                  className="flex flex-col gap-2 py-4 transition hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{experiment.title}</span>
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
                      {experiment.isDemo ? (
                        <Badge
                          variant="outline"
                          className="border-warning/40 bg-warning/15 text-warning-foreground"
                        >
                          {DEMO_LABEL}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {experiment.code} · 对照 {controlBatchCode} / 实验{" "}
                      {treatmentBatchCode}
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

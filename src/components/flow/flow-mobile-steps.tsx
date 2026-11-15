"use client";

import { cn } from "@/lib/utils";
import type { FlowStageNode } from "@/data/production-flow-demo";

/** 主链顺序；隔离不插在中间，作为质检的异常分支 */
const MAIN_ORDER: FlowStageNode["id"][] = [
  "intake",
  "qc",
  "plan",
  "roast",
  "cupping",
  "release",
  "roasted",
  "ship",
];

export function FlowMobileSteps({
  stages,
  selectedId,
  onSelect,
  showHoldPath,
}: {
  stages: FlowStageNode[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  showHoldPath: boolean;
}) {
  const byId = new Map(stages.map((s) => [s.id, s]));
  const main = MAIN_ORDER.map((id) => byId.get(id)).filter(
    (s): s is FlowStageNode => Boolean(s),
  );
  const quarantine = byId.get("quarantine");

  return (
    <ol className="space-y-0 md:hidden" aria-label="生产流程步骤">
      {main.map((stage, i) => {
        const onPath = showHoldPath && stage.isHoldPath;
        return (
          <li key={stage.id} className="relative">
            <button
              type="button"
              onClick={() => onSelect(stage.id)}
              data-stage-id={stage.id}
              className={cn(
                "flex w-full min-h-14 items-start gap-3 rounded-xl border bg-bg-elevated px-3 py-3 text-left shadow-[0_8px_24px_rgb(36_30_25/0.04)]",
                onPath
                  ? "border-status-hold ring-1 ring-status-hold/25"
                  : "border-border",
                selectedId === stage.id && "ring-2 ring-primary/35",
              )}
            >
              <span
                className={cn(
                  "mt-1.5 size-2.5 shrink-0 rounded-full",
                  stage.status === "hold" && "bg-status-hold",
                  stage.status === "warn" && "bg-accent-orange",
                  stage.status === "pass" && "bg-status-pass",
                  stage.status === "neutral" && "bg-status-idle",
                )}
              />
              <span className="min-w-0 flex-1">
                {showHoldPath && stage.isProblemSource ? (
                  <span className="block text-[10px] font-semibold text-status-hold">
                    问题源头
                  </span>
                ) : null}
                <span className="block text-sm font-semibold text-foreground">
                  {stage.label}
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="font-num text-xl tabular-nums">
                    {stage.count}
                    <span className="ml-1 text-xs text-text-tertiary">
                      {stage.countUnit}
                    </span>
                  </span>
                  <span className="font-num text-xs tabular-nums text-text-secondary">
                    {stage.secondary}
                  </span>
                </span>
                {stage.exceptionLine ? (
                  <span className="mt-1 block text-[11px] text-status-hold">
                    {stage.exceptionLine}
                  </span>
                ) : null}
              </span>
            </button>

            {/* 质检后伸出隔离分支 */}
            {stage.id === "qc" && quarantine ? (
              <div className="ml-5 border-l-2 border-status-hold py-2 pl-3">
                <button
                  type="button"
                  onClick={() => onSelect(quarantine.id)}
                  data-stage-id={quarantine.id}
                  className={cn(
                    "flex w-full min-h-12 items-start gap-2 rounded-xl border border-status-hold/50 bg-status-hold-bg/30 px-3 py-2 text-left",
                    selectedId === quarantine.id && "ring-2 ring-status-hold/40",
                  )}
                >
                  <span className="mt-1 size-2 shrink-0 rounded-full bg-status-hold" />
                  <span>
                    <span className="block text-sm font-semibold text-status-hold">
                      {quarantine.label}
                    </span>
                    <span className="font-num text-sm tabular-nums">
                      {quarantine.count} {quarantine.countUnit} ·{" "}
                      {quarantine.secondary}
                    </span>
                  </span>
                </button>
              </div>
            ) : null}

            {i < main.length - 1 ? (
              <div
                className={cn(
                  "ml-5 h-3 w-px",
                  onPath && main[i + 1]?.isHoldPath
                    ? "bg-status-hold"
                    : "bg-border-strong",
                )}
                aria-hidden
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

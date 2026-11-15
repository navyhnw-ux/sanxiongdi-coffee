"use client";

import { cn } from "@/lib/utils";
import type { FlowStageNode } from "@/data/production-flow-demo";

const MOBILE_ORDER: FlowStageNode["id"][] = [
  "intake",
  "qc",
  "quarantine",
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
  const ordered = MOBILE_ORDER.map((id) => byId.get(id)).filter(
    (s): s is FlowStageNode => Boolean(s),
  );

  return (
    <ol className="space-y-0 md:hidden" aria-label="生产流程步骤">
      {ordered.map((stage, i) => {
        const next = ordered[i + 1];
        const onPath = showHoldPath && stage.isHoldPath;
        const linkHold = onPath && next?.isHoldPath;
        return (
          <li key={stage.id} className="relative">
            <button
              type="button"
              onClick={() => onSelect(stage.id)}
              data-stage-id={stage.id}
              className={cn(
                "flex w-full min-h-14 items-start gap-3 rounded-md border bg-bg-elevated px-3 py-3 text-left shadow-[0_8px_24px_rgb(36_30_25/0.05)]",
                onPath
                  ? "border-status-hold ring-1 ring-status-hold/25"
                  : "border-border",
                selectedId === stage.id && "bg-background",
                showHoldPath &&
                  stage.isProblemSource &&
                  "border-2 border-status-hold",
              )}
            >
              <span
                className={cn(
                  "mt-1.5 size-2.5 shrink-0 rounded-full",
                  stage.status === "hold" && "bg-status-hold",
                  stage.status === "warn" && "bg-status-warn",
                  stage.status === "pass" && "bg-status-pass",
                  stage.status === "neutral" && "bg-border-strong",
                )}
              />
              <span className="min-w-0 flex-1">
                {showHoldPath && stage.isProblemSource ? (
                  <span className="block text-[10px] font-semibold text-status-hold">
                    问题源头
                  </span>
                ) : null}
                <span className="block text-sm font-medium text-foreground">
                  {stage.label}
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xl tabular-nums text-foreground">
                    {stage.count}
                    <span className="ml-1 text-xs text-text-tertiary">
                      {stage.countUnit}
                    </span>
                  </span>
                  <span className="font-mono text-xs tabular-nums text-text-secondary">
                    {stage.secondary}
                  </span>
                </span>
              </span>
            </button>
            {i < ordered.length - 1 ? (
              <div
                className={cn(
                  "ml-5 h-4 w-px",
                  linkHold ? "bg-status-hold" : "bg-border-strong",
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

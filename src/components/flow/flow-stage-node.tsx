"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { cn } from "@/lib/utils";
import type { FlowStageNode as StageData } from "@/data/production-flow-demo";

export type StageRfNode = Node<StageData, "stage">;

function statusDot(status: StageData["status"]) {
  if (status === "hold") return "bg-status-hold";
  if (status === "warn") return "bg-status-warn";
  if (status === "pass") return "bg-status-pass";
  return "bg-border-strong";
}

function FlowStageNodeInner({ data, selected }: NodeProps<StageRfNode>) {
  return (
    <div
      className={cn(
        "relative w-[188px] rounded-md border bg-bg-elevated px-3 py-2.5 shadow-[0_10px_28px_rgb(36_30_25/0.06)] transition-shadow",
        data.isHoldPath
          ? "border-status-hold ring-1 ring-status-hold/30"
          : "border-border",
        selected && "shadow-[0_14px_36px_rgb(36_30_25/0.12)]",
        data.isProblemSource && "border-2 border-status-hold",
      )}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2 !w-2 !border-border-strong !bg-bg-elevated"
      />
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2 !w-2 !border-border-strong !bg-bg-elevated"
      />

      {data.isProblemSource ? (
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-status-hold">
          问题源头
        </p>
      ) : null}

      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] font-medium leading-tight text-foreground">
          {data.label}
        </p>
        <span
          className={cn("mt-1 size-2 shrink-0 rounded-full", statusDot(data.status))}
          aria-hidden
        />
      </div>

      <div className="mt-2 flex items-baseline gap-1.5">
        <span className="font-mono text-2xl font-medium tabular-nums leading-none text-foreground">
          {data.count}
        </span>
        <span className="text-[11px] text-text-tertiary">{data.countUnit}</span>
        <span className="ml-auto font-mono text-[11px] tabular-nums text-text-secondary">
          {data.secondary}
        </span>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <span
          className={cn(
            "inline-flex h-5 items-center rounded px-1.5 text-[10px] font-medium",
            data.status === "hold" && "bg-status-hold-bg text-status-hold",
            data.status === "warn" && "bg-accent-orange-bg text-accent-orange",
            data.status === "pass" && "bg-status-pass-bg text-status-pass",
            data.status === "neutral" && "bg-bg-subtle text-text-secondary",
          )}
        >
          {data.statusLabel}
        </span>
        {data.pending > 0 ? (
          <span className="font-mono text-[10px] tabular-nums text-text-tertiary">
            待办 {data.pending}
          </span>
        ) : null}
      </div>

      {/* micro orange bar for warn pending load */}
      {data.pending > 0 ? (
        <div className="mt-2 h-0.5 w-full overflow-hidden rounded-full bg-bg-subtle">
          <div
            className="h-full bg-accent-orange-bar"
            style={{ width: `${Math.min(100, data.pending * 28)}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}

export const FlowStageNode = memo(FlowStageNodeInner);

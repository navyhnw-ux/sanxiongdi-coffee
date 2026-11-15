"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { cn } from "@/lib/utils";
import type { FlowStageNode as StageData } from "@/data/production-flow-demo";
import { FLOW_NODE_H, FLOW_NODE_W } from "@/components/flow/layout-with-dagre";

export type StageRfNode = Node<StageData, "stage">;

function statusDot(status: StageData["status"]) {
  if (status === "hold") return "bg-status-hold";
  if (status === "warn") return "bg-accent-orange";
  if (status === "pass") return "bg-status-pass";
  return "bg-border-strong";
}

/** 进行中类状态用橙色强调（仅状态标签/条） */
function usesOrangeAccent(data: StageData) {
  if (data.status === "warn") return true;
  return /进行中|烘焙中|待开|待发|待办/.test(data.statusLabel + data.secondary);
}

function FlowStageNodeInner({ data, selected }: NodeProps<StageRfNode>) {
  const orange = usesOrangeAccent(data);
  const showBar = data.pending > 0 || orange || data.status === "hold";

  return (
    <div
      className={cn(
        "relative rounded-md border bg-bg-elevated px-3.5 py-3 shadow-[0_10px_28px_rgb(36_30_25/0.07)] transition-shadow",
        data.isHoldPath
          ? "border-status-hold ring-1 ring-status-hold/30"
          : "border-border",
        selected && "shadow-[0_14px_36px_rgb(36_30_25/0.12)]",
        data.isProblemSource && "border-2 border-status-hold",
      )}
      style={{ width: FLOW_NODE_W, minHeight: FLOW_NODE_H }}
    >
      <Handle
        type="target"
        position={Position.Left}
        id="left"
        className="!h-2.5 !w-2.5 !border-border-strong !bg-bg-elevated"
      />
      <Handle
        type="target"
        position={Position.Top}
        id="top"
        className="!h-2.5 !w-2.5 !border-border-strong !bg-bg-elevated"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="right"
        className="!h-2.5 !w-2.5 !border-border-strong !bg-bg-elevated"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        className="!h-2.5 !w-2.5 !border-border-strong !bg-bg-elevated"
      />

      {data.isProblemSource ? (
        <p className="mb-1 text-xs font-semibold tracking-wide text-status-hold">
          问题源头
        </p>
      ) : null}

      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium leading-snug text-foreground sm:text-[13px]">
          {data.label}
        </p>
        <span
          className={cn(
            "mt-1 size-2.5 shrink-0 rounded-full",
            orange && data.status !== "hold"
              ? "bg-accent-orange"
              : statusDot(data.status),
          )}
          aria-hidden
        />
      </div>

      <div className="mt-2.5 flex items-baseline gap-1.5">
        <span className="font-mono text-[28px] font-medium tabular-nums leading-none text-foreground">
          {data.count}
        </span>
        <span className="text-xs text-text-tertiary">{data.countUnit}</span>
        <span className="ml-auto font-mono text-xs tabular-nums text-text-secondary">
          {data.secondary}
        </span>
      </div>

      <div className="mt-2.5 flex items-center gap-2">
        <span
          className={cn(
            "inline-flex h-6 items-center rounded px-2 text-xs font-medium",
            data.status === "hold" && "bg-status-hold-bg text-status-hold",
            data.status === "pass" &&
              !orange &&
              "bg-status-pass-bg text-status-pass",
            orange &&
              data.status !== "hold" &&
              "bg-accent-orange-bg text-accent-orange",
            data.status === "neutral" &&
              !orange &&
              "bg-bg-subtle text-text-secondary",
          )}
        >
          {data.statusLabel}
        </span>
        {data.pending > 0 ? (
          <span className="font-mono text-xs tabular-nums text-text-tertiary">
            待办 {data.pending}
          </span>
        ) : null}
      </div>

      {showBar ? (
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-bg-subtle">
          <div
            className={cn(
              "h-full",
              data.status === "hold"
                ? "bg-status-hold"
                : orange
                  ? "bg-accent-orange-bar"
                  : "bg-status-pass",
            )}
            style={{
              width: `${Math.min(
                100,
                data.status === "hold"
                  ? 36
                  : data.pending > 0
                    ? 24 + data.pending * 22
                    : 72,
              )}%`,
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

export const FlowStageNode = memo(FlowStageNodeInner);

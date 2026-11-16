"use client";

import { memo } from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { cn } from "@/lib/utils";
import type { FlowStageNode as StageData } from "@/data/production-flow-demo";
import { FLOW_NODE_H, FLOW_NODE_W } from "@/components/flow/layout-with-dagre";

export type StageRfNode = Node<StageData, "stage">;

function FlowStageNodeInner({ data, selected }: NodeProps<StageRfNode>) {
  const warn =
    data.status === "warn" ||
    /进行中|烘焙中|待开|待发|待复测|待处理/.test(data.statusLabel);

  return (
    <div
      className={cn(
        "relative flex flex-col rounded-xl border bg-bg-elevated px-3.5 py-3 shadow-[0_8px_24px_rgb(36_30_25/0.05)]",
        data.isHoldPath
          ? "border-status-hold ring-1 ring-status-hold/25"
          : "border-border",
        selected && "ring-2 ring-primary/30",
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
        type="source"
        position={Position.Left}
        id="left-src"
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
        position={Position.Top}
        id="top-src"
        className="!h-2.5 !w-2.5 !border-border-strong !bg-bg-elevated"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="right"
        className="!h-2.5 !w-2.5 !border-border-strong !bg-bg-elevated"
      />
      <Handle
        type="target"
        position={Position.Right}
        id="right-tgt"
        className="!h-2.5 !w-2.5 !border-border-strong !bg-bg-elevated"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        className="!h-2.5 !w-2.5 !border-border-strong !bg-bg-elevated"
      />
      <Handle
        type="target"
        position={Position.Bottom}
        id="bottom-tgt"
        className="!h-2.5 !w-2.5 !border-border-strong !bg-bg-elevated"
      />

      {/* L1: 名称 + 异常状态 */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {data.isProblemSource ? (
            <p className="text-[11px] font-semibold text-status-hold">问题源头</p>
          ) : null}
          <p className="text-sm font-semibold leading-snug text-foreground">
            {data.label}
          </p>
        </div>
        <span
          className={cn(
            "inline-flex shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
            data.status === "hold" && "bg-status-hold-bg text-status-hold",
            data.status === "pass" &&
              !warn &&
              "bg-status-pass-bg text-status-pass",
            warn &&
              data.status !== "hold" &&
              "bg-accent-orange-bg text-accent-orange",
            data.status === "neutral" &&
              !warn &&
              "bg-status-idle-bg text-status-idle",
          )}
        >
          {data.statusLabel}
        </span>
      </div>

      {/* L2: 核心数量 */}
      <div className="mt-2 flex items-baseline gap-1.5">
        <span className="font-num text-[28px] tabular-nums leading-none text-foreground">
          {data.count}
        </span>
        <span className="text-xs text-text-tertiary">{data.countUnit}</span>
        <span className="ml-auto font-num text-xs tabular-nums text-text-secondary">
          {data.secondary}
        </span>
      </div>

      {/* L3: 辅助 / 待办 / 异常文案 */}
      <div className="mt-auto space-y-1 pt-2">
        {data.pending > 0 ? (
          <p className="text-xs text-text-tertiary">待办 {data.pending}</p>
        ) : null}
        {data.exceptionLine ? (
          <p className="truncate text-xs leading-snug text-status-hold">
            {data.exceptionLine}
          </p>
        ) : null}
        {typeof data.progress === "number" ? (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg-subtle">
            <div
              className="h-full bg-accent-orange-bar"
              style={{ width: `${Math.min(100, Math.max(0, data.progress))}%` }}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

export const FlowStageNode = memo(FlowStageNodeInner);

"use client";

import { memo } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type Edge,
  type EdgeProps,
} from "@xyflow/react";
import { cn } from "@/lib/utils";

export type MetricEdgeData = {
  kg: number;
  rateLabel: string;
  kind: "main" | "branch" | "return" | "hold";
  onHoldPath: boolean;
  /** 标签垂直偏移，避免重叠 */
  labelOffsetY?: number;
};

export type MetricRfEdge = Edge<MetricEdgeData, "metric">;

function FlowMetricEdgeInner({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  markerEnd,
}: EdgeProps<MetricRfEdge>) {
  const [path, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    curvature: data?.kind === "return" ? 0.35 : 0.2,
  });

  const hold = Boolean(data?.onHoldPath);
  const isReturn = data?.kind === "return";
  const isHoldBranch = data?.kind === "hold";
  const offsetY =
    data?.labelOffsetY ??
    (isReturn ? 18 : isHoldBranch ? -16 : 0);

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={{
          stroke: hold
            ? "var(--status-hold)"
            : isHoldBranch
              ? "var(--status-hold)"
              : isReturn
                ? "var(--accent-orange)"
                : "var(--border-strong)",
          strokeWidth: hold || isHoldBranch ? 2.25 : 1.75,
          strokeDasharray: isReturn ? "6 4" : undefined,
        }}
      />
      <EdgeLabelRenderer>
        <div
          className={cn(
            "nodrag nopan pointer-events-none absolute rounded border bg-bg-elevated px-2 py-1 text-xs leading-tight shadow-sm",
            hold || isHoldBranch
              ? "border-status-hold/40 text-status-hold"
              : isReturn
                ? "border-accent-orange/40 text-accent-orange"
                : "border-border text-text-secondary",
          )}
          style={{
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY + offsetY}px)`,
          }}
        >
          <span className="font-mono tabular-nums">
            {data?.kg != null ? `${data.kg} kg` : "—"}
          </span>
          {data?.rateLabel ? (
            <span className="ml-1.5 opacity-90">{data.rateLabel}</span>
          ) : null}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export const FlowMetricEdge = memo(FlowMetricEdgeInner);

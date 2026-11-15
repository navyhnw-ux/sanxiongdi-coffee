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
  });

  const hold = Boolean(data?.onHoldPath || data?.kind === "hold");
  const isReturn = data?.kind === "return";

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={{
          stroke: hold
            ? "var(--status-hold)"
            : isReturn
              ? "var(--accent-orange)"
              : "var(--border-strong)",
          strokeWidth: hold ? 2 : 1.5,
          strokeDasharray: isReturn ? "5 4" : undefined,
        }}
      />
      <EdgeLabelRenderer>
        <div
          className={cn(
            "nodrag nopan pointer-events-none absolute rounded border bg-bg-elevated px-1.5 py-0.5 text-[10px] leading-tight shadow-sm",
            hold
              ? "border-status-hold/40 text-status-hold"
              : "border-border text-text-secondary",
          )}
          style={{
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
          }}
        >
          <span className="font-mono tabular-nums">
            {data?.kg != null ? `${data.kg} kg` : "—"}
          </span>
          {data?.rateLabel ? (
            <span className="ml-1 opacity-80">{data.rateLabel}</span>
          ) : null}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export const FlowMetricEdge = memo(FlowMetricEdgeInner);

"use client";

import { memo } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  getSmoothStepPath,
  type Edge,
  type EdgeProps,
} from "@xyflow/react";
import { cn } from "@/lib/utils";

export type MetricEdgeData = {
  kg: number;
  rateLabel: string;
  kind: "main" | "branch" | "return" | "hold";
  onHoldPath: boolean;
  /** 0–1 along path, or 'start'/'end' via number */
  labelPosition?: number;
  labelOffsetY?: number;
  /** 自定义折线点（画布坐标）— 隔离绕行 */
  bypassPoints?: { x: number; y: number }[];
};

export type MetricRfEdge = Edge<MetricEdgeData, "metric">;

function pointsToPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return "";
  const [first, ...rest] = pts;
  return `M ${first!.x} ${first!.y} ${rest.map((p) => `L ${p.x} ${p.y}`).join(" ")}`;
}

function labelAt(
  pts: { x: number; y: number }[],
  t: number,
): { x: number; y: number } {
  if (pts.length < 2) return pts[0] ?? { x: 0, y: 0 };
  const lens: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    lens.push(d);
    total += d;
  }
  let dist = total * Math.min(1, Math.max(0, t));
  for (let i = 0; i < lens.length; i++) {
    const d = lens[i]!;
    if (dist <= d || i === lens.length - 1) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const r = d === 0 ? 0 : dist / d;
      return { x: a.x + (b.x - a.x) * r, y: a.y + (b.y - a.y) * r };
    }
    dist -= d;
  }
  return pts[pts.length - 1]!;
}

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
  const kind = data?.kind ?? "main";
  const hold = Boolean(data?.onHoldPath) || kind === "hold";
  const isReturn = kind === "return";
  const bypass = data?.bypassPoints;

  let path: string;
  let labelX: number;
  let labelY: number;

  if (bypass && bypass.length >= 2) {
    path = pointsToPath(bypass);
    const mid = labelAt(bypass, data?.labelPosition ?? 0.45);
    labelX = mid.x;
    labelY = mid.y + (data?.labelOffsetY ?? 0);
  } else if (hold) {
    const [p, lx, ly] = getSmoothStepPath({
      sourceX,
      sourceY,
      targetX,
      targetY,
      sourcePosition,
      targetPosition,
      borderRadius: 12,
      offset: 28,
    });
    path = p;
    labelX = lx;
    labelY = ly + (data?.labelOffsetY ?? -12);
  } else if (isReturn) {
    // 回流虚线：在节点下方留出折线，避免贴底边穿过卡片
    const dip = Math.max(sourceY, targetY) + 40;
    const pts = [
      { x: sourceX, y: sourceY },
      { x: sourceX, y: dip },
      { x: targetX, y: dip },
      { x: targetX, y: targetY },
    ];
    path = pointsToPath(pts);
    const mid = labelAt(pts, data?.labelPosition ?? 0.5);
    labelX = mid.x;
    labelY = mid.y + (data?.labelOffsetY ?? 0);
  } else {
    const [p, lx, ly] = getBezierPath({
      sourceX,
      sourceY,
      targetX,
      targetY,
      sourcePosition,
      targetPosition,
      curvature: 0.15,
    });
    path = p;
    const t = data?.labelPosition ?? 0.5;
    labelX = sourceX + (targetX - sourceX) * t;
    labelY = ly + (data?.labelOffsetY ?? 0);
    if (Math.abs(t - 0.5) < 0.05) {
      labelX = lx;
      labelY = ly + (data?.labelOffsetY ?? 0);
    }
  }

  const stroke = hold
    ? "var(--edge-hold)"
    : isReturn
      ? "var(--edge-return)"
      : "var(--edge-main)";

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={{
          stroke,
          strokeWidth: hold ? 2.75 : isReturn ? 1.75 : 1.5,
          strokeDasharray: isReturn ? "6 4" : undefined,
        }}
      />
      <EdgeLabelRenderer>
        <div
          className={cn(
            "nodrag nopan absolute z-50 rounded-md border bg-bg-elevated px-2 py-1 text-xs leading-tight shadow-sm",
            hold
              ? "border-status-hold/40 text-status-hold"
              : isReturn
                ? "border-accent-orange/40 text-accent-orange"
                : "border-border text-text-secondary",
          )}
          style={{
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: "none",
          }}
        >
          {data?.kg != null && data.kg > 0 ? (
            <span className="font-num tabular-nums">{data.kg} kg</span>
          ) : null}
          {data?.rateLabel ? (
            <span
              className={cn(
                "opacity-90",
                data?.kg != null && data.kg > 0 ? "ml-1.5" : undefined,
              )}
            >
              {data.kg === 0 && data.rateLabel === "隔离处置"
                ? "待处置"
                : data.rateLabel}
            </span>
          ) : data?.kg === 0 ? (
            <span>待处置</span>
          ) : null}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export const FlowMetricEdge = memo(FlowMetricEdgeInner);

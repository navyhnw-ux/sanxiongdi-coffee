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
  brief?: string;
  /** 当前是否展开简述 */
  briefOpen?: boolean;
  onToggleBrief?: (edgeId: string) => void;
  /** 0–1 along path, or 'start'/'end' via number */
  labelPosition?: number;
  labelOffsetY?: number;
  /** 画布坐标上的标注锚点；优先于沿路径比例 */
  labelPoint?: { x: number; y: number };
  /** 自定义折线点（画布坐标）— 隔离绕行 / 退回重焙 */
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
  const brief = data?.brief?.trim() || "";
  const briefOpen = Boolean(data?.briefOpen);

  let path: string;
  let labelX: number;
  let labelY: number;

  if (bypass && bypass.length >= 2) {
    path = pointsToPath(bypass);
    const mid =
      data?.labelPoint ?? labelAt(bypass, data?.labelPosition ?? 0.45);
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
    // 回流虚线走得更低，避开主链标注；正式路径由 bypassPoints 给出
    const dip = Math.max(sourceY, targetY) + 72;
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

  const labelText = (
    <>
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
    </>
  );

  return (
    <>
      {/* 隔离红线底衬：用背景色加宽描边遮蔽下方交叉的主流程线 */}
      {hold ? (
        <path
          d={path}
          fill="none"
          stroke="var(--background)"
          strokeWidth={9}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="react-flow__edge-interaction"
          style={{ pointerEvents: "none" }}
          aria-hidden
        />
      ) : null}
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
          className="nodrag nopan absolute z-[60]"
          style={{
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: "all",
          }}
        >
          <button
            type="button"
            data-testid={`flow-edge-label-${id}`}
            aria-expanded={briefOpen}
            aria-controls={brief ? `flow-edge-brief-${id}` : undefined}
            title={brief ? "点击查看简述" : undefined}
            onClick={(e) => {
              e.stopPropagation();
              if (!brief) return;
              data?.onToggleBrief?.(id);
            }}
            className={cn(
              "rounded-md border bg-bg-elevated px-2 py-1 text-left text-xs leading-tight shadow-sm transition-colors",
              brief && "cursor-pointer hover:bg-bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              !brief && "cursor-default",
              hold
                ? "border-status-hold/40 text-status-hold"
                : isReturn
                  ? "border-accent-orange/40 text-accent-orange"
                  : "border-border text-text-secondary",
              briefOpen && "ring-2 ring-ring/40",
            )}
          >
            {labelText}
          </button>
          {brief && briefOpen ? (
            <div
              id={`flow-edge-brief-${id}`}
              role="tooltip"
              data-testid={`flow-edge-brief-${id}`}
              className={cn(
                "absolute left-1/2 top-[calc(100%+6px)] z-[70] w-max max-w-[220px] -translate-x-1/2 rounded-lg border border-border bg-bg-elevated px-2.5 py-2 text-left text-[11px] leading-snug text-foreground shadow-md",
                "animate-[fade-up_160ms_ease-out]",
              )}
            >
              <p className="text-[10px] font-medium tracking-wide text-text-tertiary">
                简述
              </p>
              <p className="mt-0.5">{brief}</p>
            </div>
          ) : null}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export const FlowMetricEdge = memo(FlowMetricEdgeInner);

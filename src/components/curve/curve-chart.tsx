"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { RoRPoint, RoastEvent, RoastSample } from "@/domain/types";
import { suggestRoRDomain } from "@/domain/ror";
import { PhaseBar, type PhaseSegment } from "@/components/ui/phase-bar";
import { readCssVar } from "@/lib/css-var";
import { cn } from "@/lib/utils";

function subscribeNoop() {
  return () => {};
}
function clientTrue() {
  return true;
}
function serverFalse() {
  return false;
}

function formatMmSs(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function buildChartPoints(
  samples: RoastSample[],
  rorPoints: RoRPoint[],
) {
  const rorMap = new Map(
    rorPoints.map((p) => [p.tSeconds, p.valueCPerMin] as const),
  );
  const step = samples.length > 400 ? 2 : 1;
  const points = [];
  for (let i = 0; i < samples.length; i += step) {
    const s = samples[i]!;
    points.push({
      tSeconds: s.tSeconds,
      tLabel: formatMmSs(s.tSeconds),
      btC: s.btC,
      etC: s.etC,
      ror: rorMap.get(s.tSeconds) ?? null,
    });
  }
  return points;
}

const EVENT_LABEL: Record<string, string> = {
  charge: "入豆",
  tp: "TP",
  yellow: "转黄",
  fcs: "一爆",
  fce: "一爆结束",
  drop: "出豆",
};

function buildPhases(events: RoastEvent[]): PhaseSegment[] {
  const byType = (t: string) => events.find((e) => e.type === t)?.tSeconds;
  const charge = byType("charge") ?? 0;
  const yellow = byType("yellow");
  const fcs = byType("fcs");
  const drop = byType("drop");
  if (yellow == null || fcs == null || drop == null || drop <= charge) {
    return [
      { id: "dry", label: "脱水", share: 1, tone: "dry" },
      { id: "mai", label: "美拉德", share: 1, tone: "maillard" },
      { id: "dev", label: "发展", share: 1, tone: "dev" },
    ];
  }
  return [
    { id: "dry", label: "脱水", share: Math.max(0.01, yellow - charge), tone: "dry" },
    {
      id: "mai",
      label: "美拉德",
      share: Math.max(0.01, fcs - yellow),
      tone: "maillard",
    },
    {
      id: "dev",
      label: "发展",
      share: Math.max(0.01, drop - fcs),
      tone: "dev",
    },
  ];
}

export function CurveChart({
  samples,
  rorPoints,
  events,
  showBt = true,
  showEt = true,
  showRor = true,
  className,
  compact = false,
}: {
  samples: RoastSample[];
  rorPoints: RoRPoint[];
  events?: RoastEvent[];
  showBt?: boolean;
  showEt?: boolean;
  showRor?: boolean;
  className?: string;
  compact?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mounted = useSyncExternalStore(subscribeNoop, clientTrue, serverFalse);
  const [width, setWidth] = useState(320);
  const colors = useMemo(() => {
    if (!mounted) {
      return {
        bt: "#1f4e40",
        et: "#9a4e24",
        ror: "#2f5f7a",
        grid: "#d4d0c6",
        muted: "#6b645b",
        elevated: "#fffcf7",
        ref: "#8a8478",
      };
    }
    return {
      bt: readCssVar("--curve-bt", "#1f4e40"),
      et: readCssVar("--curve-et", "#9a4e24"),
      ror: readCssVar("--curve-ror", "#2f5f7a"),
      grid: readCssVar("--border", "#d4d0c6"),
      muted: readCssVar("--text-tertiary", "#6b645b"),
      elevated: readCssVar("--bg-elevated", "#fffcf7"),
      ref: readCssVar("--curve-ref", "#8a8478"),
    };
  }, [mounted]);
  const data = buildChartPoints(samples, rorPoints);
  const narrow = width < 480;
  const height = compact ? 220 : narrow ? 300 : 380;
  const chartMargin = {
    top: 12,
    right: showRor ? (narrow ? 36 : 28) : 12,
    left: narrow ? 2 : 0,
    bottom: 8,
  };
  const rorAxisWidth = narrow ? 48 : 52;
  const eventList = useMemo(() => events ?? [], [events]);
  const phases = useMemo(() => buildPhases(eventList), [eventList]);
  const fcs = eventList.find((e) => e.type === "fcs");
  const drop = eventList.find((e) => e.type === "drop");
  const rorDomain = useMemo(
    () => suggestRoRDomain(rorPoints),
    [rorPoints],
  );

  useEffect(() => {
    if (!mounted) return;
    const el = hostRef.current;
    if (!el) return;
    const apply = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    window.addEventListener("resize", apply);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", apply);
    };
  }, [mounted]);

  return (
    <div
      className={cn(
        "w-full min-w-0 border border-border bg-bg-elevated p-2 md:p-3",
        className,
      )}
    >
      <div
        ref={hostRef}
        className="w-full min-w-0 overflow-hidden"
        style={{ height }}
        data-chart-width={width}
      >
        {mounted ? (
          <LineChart
            width={width}
            height={height}
            data={data}
            margin={chartMargin}
          >
            <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="tLabel"
              tick={{ fontSize: 11, fill: colors.muted }}
              minTickGap={narrow ? 36 : 28}
            />
            <YAxis
              yAxisId="temp"
              tick={{ fontSize: 11, fill: colors.muted }}
              unit="°C"
              width={narrow ? 40 : 44}
              domain={["auto", "auto"]}
            />
            {showRor ? (
              <YAxis
                yAxisId="ror"
                orientation="right"
                tick={{ fontSize: 11, fill: colors.muted }}
                unit="/min"
                width={rorAxisWidth}
                domain={rorDomain}
                allowDataOverflow
              />
            ) : null}
            <Tooltip
              contentStyle={{
                background: colors.elevated,
                border: `1px solid ${colors.grid}`,
                borderRadius: 6,
                fontSize: 12,
              }}
              formatter={(value, name) => {
                if (value == null || value === "") return ["—", String(name)];
                const n = Number(value);
                if (name === "ror") return [`${n.toFixed(1)} °C/min`, "RoR"];
                if (name === "btC") return [`${n.toFixed(1)} °C`, "BT"];
                if (name === "etC") return [`${n.toFixed(1)} °C`, "ET"];
                return [String(value), String(name)];
              }}
              labelFormatter={(label) => `t = ${label}`}
            />
            {fcs && drop ? (
              <ReferenceArea
                yAxisId="temp"
                x1={formatMmSs(fcs.tSeconds)}
                x2={formatMmSs(drop.tSeconds)}
                fill={colors.ref}
                fillOpacity={0.08}
                strokeOpacity={0}
              />
            ) : null}
            {showBt ? (
              <Line
                yAxisId="temp"
                type="monotone"
                dataKey="btC"
                name="BT"
                stroke={colors.bt}
                strokeWidth={2}
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
            ) : null}
            {showEt ? (
              <Line
                yAxisId="temp"
                type="monotone"
                dataKey="etC"
                name="ET"
                stroke={colors.et}
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
            ) : null}
            {showRor ? (
              <Line
                yAxisId="ror"
                type="monotone"
                dataKey="ror"
                name="RoR"
                stroke={colors.ror}
                strokeWidth={1.75}
                dot={false}
                connectNulls={false}
                isAnimationActive={false}
              />
            ) : null}
            {eventList.map((ev) => (
              <ReferenceLine
                key={`${ev.type}-${ev.tSeconds}`}
                yAxisId="temp"
                x={formatMmSs(ev.tSeconds)}
                stroke={colors.muted}
                strokeDasharray="2 2"
                label={{
                  value: EVENT_LABEL[ev.type] ?? ev.type,
                  position: "insideTop",
                  fill: colors.muted,
                  fontSize: 10,
                }}
              />
            ))}
          </LineChart>
        ) : (
          <div className="skeleton h-full w-full" />
        )}
      </div>
      <PhaseBar segments={phases} className="mt-3" />
      <ul
        className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-foreground"
        aria-label="曲线图例"
      >
        {showBt ? (
          <li className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-curve-bt" aria-hidden />
            BT
          </li>
        ) : null}
        {showEt ? (
          <li className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-0.5 w-4 border-t-2 border-dashed border-curve-et"
              aria-hidden
            />
            ET
          </li>
        ) : null}
        {showRor ? (
          <li className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-curve-ror" aria-hidden />
            RoR
          </li>
        ) : null}
      </ul>
    </div>
  );
}

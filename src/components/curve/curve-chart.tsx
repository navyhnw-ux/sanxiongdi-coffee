"use client";

import { useEffect, useRef, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { RoRPoint, RoastEvent, RoastSample } from "@/domain/types";
import { cn } from "@/lib/utils";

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
  charge: "Charge",
  tp: "TP",
  yellow: "Yellow",
  fcs: "FCs",
  fce: "FCe",
  drop: "Drop",
};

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
  const [width, setWidth] = useState(600);
  const data = buildChartPoints(samples, rorPoints);
  const narrow = width < 480;
  // 窄屏略降图高，并把底部留给图例，避免 RoR 图例被容器裁切
  const height = compact ? 240 : narrow ? 300 : 360;
  const chartMargin = {
    top: 10,
    // 右侧为 RoR 轴预留，避免贴边/裁切
    right: showRor ? (narrow ? 28 : 20) : 12,
    left: narrow ? 2 : 0,
    bottom: narrow ? 36 : 28,
  };
  const rorAxisWidth = narrow ? 44 : 52;

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const update = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next >= 280) setWidth(next);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const strokeBt = "#2f4a3d";
  const strokeEt = "#a67c52";
  const strokeRor = "#4d6b57";
  const strokeGrid = "#d9d2c5";
  const strokeMuted = "#6b6358";

  return (
    <div
      className={cn(
        "w-full min-w-0 rounded-lg border border-border bg-card/40 p-2 md:p-3",
        className,
      )}
    >
      <div
        ref={hostRef}
        className="w-full min-w-0"
        style={{ height }}
      >
        <LineChart
          width={width}
          height={height}
          data={data}
          margin={chartMargin}
        >
          <CartesianGrid stroke={strokeGrid} strokeDasharray="3 3" />
          <XAxis
            dataKey="tLabel"
            tick={{ fontSize: 11, fill: strokeMuted }}
            minTickGap={narrow ? 36 : 28}
          />
          <YAxis
            yAxisId="temp"
            tick={{ fontSize: 11, fill: strokeMuted }}
            unit="°C"
            width={narrow ? 40 : 44}
            domain={["auto", "auto"]}
          />
          {showRor ? (
            <YAxis
              yAxisId="ror"
              orientation="right"
              tick={{ fontSize: 11, fill: strokeMuted }}
              unit="/min"
              width={rorAxisWidth}
              domain={["auto", "auto"]}
            />
          ) : null}
          <Tooltip
            contentStyle={{
              background: "#f7f3ea",
              border: `1px solid ${strokeGrid}`,
              borderRadius: 8,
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
          <Legend
            verticalAlign="bottom"
            height={28}
            wrapperStyle={{ paddingTop: 4 }}
          />
          {showBt ? (
            <Line
              yAxisId="temp"
              type="monotone"
              dataKey="btC"
              name="BT"
              stroke={strokeBt}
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
              stroke={strokeEt}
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
              stroke={strokeRor}
              strokeWidth={1.75}
              dot={false}
              connectNulls={false}
              isAnimationActive={false}
            />
          ) : null}
          {(events ?? []).map((ev) => (
            <ReferenceLine
              key={`${ev.type}-${ev.tSeconds}`}
              yAxisId="temp"
              x={formatMmSs(ev.tSeconds)}
              stroke={strokeMuted}
              strokeDasharray="2 2"
              label={{
                value: EVENT_LABEL[ev.type] ?? ev.type,
                position: "insideTop",
                fill: strokeMuted,
                fontSize: 10,
              }}
            />
          ))}
        </LineChart>
      </div>
      <p className="mt-1 px-1 text-[11px] text-muted-foreground">
        原始 BT 未用平滑线掩盖；RoR 缺口处为空白（不填 0）。ET 用虚线区分色觉。
      </p>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { FlowTimelinePoint } from "@/data/production-flow-demo";
import { cn } from "@/lib/utils";

function expand30(base: FlowTimelinePoint[]): FlowTimelinePoint[] {
  const extra = Array.from({ length: 23 }, (_, i) => {
    const src = base[i % base.length]!;
    return {
      day: `10/${String(18 + i).padStart(2, "0")}`,
      kg: Math.round(src.kg * (0.8 + (i % 4) * 0.05)),
      holdKg: i % 7 === 3 ? src.holdKg : 0,
    };
  });
  return [...extra, ...base];
}

export function FlowTimeline({ data }: { data: FlowTimelinePoint[] }) {
  const [range, setRange] = useState<"7d" | "30d">("7d");
  const [picked, setPicked] = useState<FlowTimelinePoint | null>(null);
  const series = useMemo(
    () => (range === "7d" ? data : expand30(data)),
    [data, range],
  );

  return (
    <div
      className="border-t border-border bg-bg-elevated/90 px-4 py-3"
      data-testid="flow-timeline"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-text-secondary">流转趋势</p>
          <p className="text-[11px] text-text-tertiary">
            流转重量与隔离重量分列显示 · 点柱查看当日
          </p>
        </div>
        <div className="flex rounded-full border border-border p-0.5">
          {(["7d", "30d"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setRange(r);
                setPicked(null);
              }}
              className={cn(
                "min-h-9 rounded-full px-3 text-xs font-medium",
                range === r
                  ? "bg-primary text-text-on-primary"
                  : "text-text-secondary",
              )}
            >
              {r === "7d" ? "近 7 天" : "近 30 天"}
            </button>
          ))}
        </div>
      </div>
      {picked ? (
        <p className="mb-1 font-num text-xs tabular-nums text-text-secondary">
          {picked.day}：流转 {picked.kg} kg · 隔离 {picked.holdKg} kg
        </p>
      ) : null}
      <div className="h-[170px] w-full md:h-[140px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={series}
            margin={{ top: 4, right: 8, left: -12, bottom: 0 }}
            onClick={(state) => {
              const i = state?.activeTooltipIndex;
              if (typeof i === "number" && series[i]) setPicked(series[i]!);
            }}
          >
            <CartesianGrid
              stroke="var(--border)"
              vertical={false}
              strokeDasharray="3 3"
            />
            <XAxis
              dataKey="day"
              tick={{ fill: "var(--text-tertiary)", fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              interval={range === "30d" ? 4 : 0}
            />
            <YAxis
              tick={{ fill: "var(--text-tertiary)", fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              width={36}
            />
            <Tooltip
              contentStyle={{
                background: "var(--bg-elevated)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                fontSize: 12,
              }}
            />
            <Legend
              wrapperStyle={{ fontSize: 11, paddingTop: 4 }}
              formatter={(v) => (v === "kg" ? "流转 kg" : "隔离 kg")}
            />
            <Bar
              dataKey="kg"
              name="kg"
              fill="var(--primary)"
              fillOpacity={0.55}
              radius={[3, 3, 0, 0]}
            />
            <Bar
              dataKey="holdKg"
              name="holdKg"
              fill="var(--status-hold)"
              radius={[3, 3, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

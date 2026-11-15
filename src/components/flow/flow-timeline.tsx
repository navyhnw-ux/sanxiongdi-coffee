"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { FlowTimelinePoint } from "@/data/production-flow-demo";

export function FlowTimeline({ data }: { data: FlowTimelinePoint[] }) {
  return (
    <div
      className="border-t border-border bg-bg-elevated/90 px-4 py-3"
      data-testid="flow-timeline"
    >
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <p className="text-xs font-medium text-text-secondary">近七日流转量</p>
        <p className="font-mono text-[11px] tabular-nums text-text-tertiary">
          kg · 红区为隔离重量
        </p>
      </div>
      <div className="h-[88px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="day"
              tick={{ fill: "var(--text-tertiary)", fontSize: 10 }}
              axisLine={false}
              tickLine={false}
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
                borderRadius: 4,
                fontSize: 12,
              }}
            />
            <Area
              type="monotone"
              dataKey="kg"
              name="流转 kg"
              stroke="var(--primary)"
              fill="var(--primary)"
              fillOpacity={0.08}
              strokeWidth={1.5}
            />
            <Area
              type="monotone"
              dataKey="holdKg"
              name="隔离 kg"
              stroke="var(--status-hold)"
              fill="var(--status-hold)"
              fillOpacity={0.25}
              strokeWidth={1.5}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

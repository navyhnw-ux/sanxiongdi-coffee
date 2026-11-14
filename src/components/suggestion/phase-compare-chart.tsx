"use client";

import { useSyncExternalStore } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type PhaseCompareRow = {
  name: string;
  drying: number | null;
  maillard: number | null;
  development: number | null;
};

function subscribe() {
  return () => {};
}

function getClientSnapshot() {
  return true;
}

function getServerSnapshot() {
  return false;
}

/**
 * 阶段占比对比：仅客户端渲染；图例外置（Recharts Legend）。
 * 数值为观察比较，不是固定目标。
 */
export function PhaseCompareChart({ rows }: { rows: PhaseCompareRow[] }) {
  const mounted = useSyncExternalStore(
    subscribe,
    getClientSnapshot,
    getServerSnapshot,
  );

  if (!mounted || rows.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground">
        {rows.length === 0 ? "暂无阶段占比可比较" : "图表加载中…"}
      </div>
    );
  }

  const data = rows.map((r) => ({
    name: r.name,
    干燥: r.drying ?? undefined,
    美拉德: r.maillard ?? undefined,
    发展: r.development ?? undefined,
  }));

  // 与 CurveChart 一致：图表引擎需字面色，对齐主题 primary / warning / muted
  const fillDrying = "#6b6358";
  const fillMaillard = "#a67c52";
  const fillDevelopment = "#2f4a3d";
  const strokeGrid = "#d9d2c5";

  return (
    <div className="w-full">
      <div className="h-56 w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={strokeGrid} strokeDasharray="3 3" />
            <XAxis dataKey="name" tick={{ fontSize: 11 }} />
            <YAxis
              unit="%"
              tick={{ fontSize: 11 }}
              className="tabular-nums"
              width={40}
            />
            <Tooltip
              formatter={(value) =>
                value == null ? "—" : `${Number(value).toFixed(1)}%`
              }
            />
            <Bar dataKey="干燥" fill={fillDrying} radius={2} />
            <Bar dataKey="美拉德" fill={fillMaillard} radius={2} />
            <Bar dataKey="发展" fill={fillDevelopment} radius={2} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground" aria-label="图例">
        <li className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-muted-foreground" />
          干燥段占比
        </li>
        <li className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-warning" />
          美拉德段占比
        </li>
        <li className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-primary" />
          发展段占比
        </li>
      </ul>
      <p className="mt-1 text-xs text-muted-foreground">
        图例外置；百分比仅为同机观察对比，不是固定 DTR/阶段目标。
      </p>
    </div>
  );
}

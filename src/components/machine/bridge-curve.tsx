"use client";

import { useEffect, useState } from "react";
import { calculatePhaseMetrics } from "@/domain/roast-metrics";
import type { RoastEvent } from "@/domain/types";
import { DEFAULT_CURVE_VALIDATION_CONFIG } from "@/domain/curve-validation";

export type Batch = { id: string; batch_code: string; first_at: string; events: RoastEvent[] };
type Sample = { captured_at: string; readings: Record<string, number> };

function minutes(seconds: number) {
  const rounded = Math.round(seconds);
  return Math.floor(rounded / 60) + ":" + String(rounded % 60).padStart(2, "0");
}

function phases(batch: Batch) {
  const result = calculatePhaseMetrics(batch.events);
  if (!result.ok || new Set(batch.events.map(e => e.type)).size !== batch.events.length) return "阶段事件待核对";
  const m = result.value;
  return [`总时长 ${minutes(m.totalSeconds)}`, m.dryingSeconds !== null && `干燥 ${minutes(m.dryingSeconds)}`,
    m.maillardSeconds !== null && `梅纳 ${minutes(m.maillardSeconds)}`,
    m.developmentSeconds !== null && `发展 ${minutes(m.developmentSeconds)}（${m.dtrPercent?.toFixed(1)}%）`].filter(Boolean).join(" · ");
}

const colors = { BT: "#185740", ET: "#a45a22", RoR: "#496aa0" };

export function BridgeCurve({ device, batches, studio }: { device: string; batches: Batch[]; studio: string }) {
  const [comparison, setComparison] = useState("");
  const current = batches[0];
  const other = batches.slice(1).find(b => b.id === comparison);
  const [points, setPoints] = useState<{ key: string; series: Sample[][] } | null>();
  const key = JSON.stringify([studio, device, current.id, other?.id]);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        if (document.hidden) return;
        const series = await Promise.all([current.id, other?.id].filter((id): id is string => !!id).map(async batch => {
          const query = new URLSearchParams({ device, batch });
          const response = await fetch(`/api/machines/curve?${query}`, {
            headers: { "x-expected-studio-id": studio }, cache: "no-store",
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
          });
          if (!response.ok) throw new Error();
          const data = await response.json() as { ok: boolean; value: Sample[] };
          if (!data.ok) throw new Error();
          return data.value.reverse();
        }));
        if (!controller.signal.aborted) setPoints({ key, series });
      } catch {
        if (!controller.signal.aborted) setPoints(null);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 5000);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [key, current.id, other?.id, device, studio]);

  const series = points?.key === key ? points.series : [];
  const starts = [current, other].map(batch => Date.parse(batch?.first_at ?? ""));
  const times = series.map((samples, i) => samples.map(s => (Date.parse(s.captured_at) - starts[i]) / 1000));
  const duration = Math.max(1, ...times.flat());
  const temperatures = series.flat().flatMap(s => [s.readings.BT, s.readings.ET]).filter(Number.isFinite);
  const rates = series.flat().map(s => s.readings.RoR).filter(Number.isFinite);
  const bottom = Math.floor(Math.min(100, ...temperatures) / 10) * 10;
  const top = Math.ceil(Math.max(200, ...temperatures) / 10) * 10;
  const minRate = Math.floor(Math.min(0, ...rates));
  const maxRate = Math.ceil(Math.max(10, ...rates));

  return <div className="min-w-0 space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span><b>{current.batch_code}</b> · 实线　<span className="text-[#185740]">BT 豆温</span>　<span className="text-[#a45a22]">ET 排风</span>　<span className="text-[#496aa0]">RoR 右轴</span></span>
      <label>对比批次 <select className="min-h-10 rounded border border-border bg-background px-2"
        value={other?.id ?? ""} onChange={e => setComparison(e.target.value)}>
        <option value="">不叠加</option>
        {batches.slice(1).map(b => <option key={b.id} value={b.id}>{b.batch_code} · 虚线</option>)}
      </select></label>
    </div>
    {!series.length ? <p role="status">{points === null ? "曲线暂不可用，正在重试。" : "正在读取采样…"}</p> :
      <svg viewBox="0 0 860 230" role="img" aria-label="BT、ET 与 RoR 对比曲线" className="w-full border-y border-border text-xs">
        {[0, 0.5, 1].map(r => <g key={r}>
          <path d={`M48 ${198-r*172}H806`} stroke="#e3e5df" />
          <text x="6" y={202-r*172} fill="#385247">{bottom+r*(top-bottom)}°</text>
          <text x="815" y={202-r*172} fill={colors.RoR}>{rates.length ? minRate+r*(maxRate-minRate) : "—"}</text>
          <text x={48+r*758} y="220" textAnchor="middle">{minutes(duration*r)}</text>
        </g>)}
        {series.map((samples, i) => (Object.keys(colors) as (keyof typeof colors)[]).map(field => {
          const rate = field === "RoR";
          let connected = false;
          const path = samples.map(({ readings }, j) => {
            if (!Number.isFinite(readings[field])) { connected = false; return ""; }
            const t = times[i][j];
            const gap = j > 0 && t - times[i][j-1] > DEFAULT_CURVE_VALIDATION_CONFIG.maxGapSeconds;
            const command = connected && !gap ? "L" : "M";
            connected = true;
            const y = rate ? (readings[field]-minRate)/(maxRate-minRate) : (readings[field]-bottom)/(top-bottom);
            return command + (48+t/duration*758).toFixed(1) + " " + (198-y*172).toFixed(1);
          }).join("");
          return <path key={i + field} d={path} fill="none" stroke={colors[field]} strokeWidth="2" strokeDasharray={i ? "6 4" : undefined} />;
        }))}
      </svg>}
    <div className="text-xs tabular-nums text-text-secondary">
      <p>{current.batch_code} · {phases(current)}</p>
      {other && <p>{other.batch_code} · {phases(other)}</p>}
      <p>横轴从各批次首个采样开始，每批最多显示最近 300 点。间隔超过 5 秒处断开。</p>
    </div>
  </div>;
}

"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Loader2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/form-alert";
import { StatusChip } from "@/components/ui/status-chip";
import { Toolbar } from "@/components/ui/toolbar";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import { readCssVar } from "@/lib/css-var";
import { ROAST_STATUS_LABEL, roastStatusTone } from "@/lib/roast-labels";
import { cn } from "@/lib/utils";
import type { RoastBatchStatus } from "@/domain/roast-batch";
import type { RoastSample } from "@/domain/types";

type BatchOption = {
  id: string;
  batchCode: string;
  status: string;
  isDemo?: boolean;
};

type Series = {
  id: string;
  batchCode: string;
  isDemo: boolean;
  samples: RoastSample[];
};

const SERIES_KEYS = ["s0", "s1", "s2", "s3", "s4", "s5"] as const;
const SERIES_VARS = [
  "--series-1",
  "--series-2",
  "--series-3",
  "--series-4",
  "--series-5",
  "--series-6",
] as const;

function formatMmSs(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

function subscribeNoop() {
  return () => {};
}

export function CurveOverlayPanel({ batches }: { batches: BatchOption[] }) {
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const [selected, setSelected] = useState<string[]>([]);
  const [series, setSeries] = useState<Series[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const colors = useMemo(() => {
    if (!mounted) return SERIES_VARS.map(() => "#1f4e40");
    return SERIES_VARS.map((v, i) =>
      readCssVar(v, ["#1f4e40", "#9a4e24", "#2f5f7a", "#6b5a8a", "#7a6a32", "#3e5c4a"][i]!),
    );
  }, [mounted]);

  const chartData = useMemo(() => {
    if (!series?.length) return [];
    const byT = new Map<number, Record<string, number | string>>();
    series.forEach((s, idx) => {
      const key = SERIES_KEYS[idx]!;
      const step = s.samples.length > 500 ? 2 : 1;
      for (let i = 0; i < s.samples.length; i += step) {
        const sample = s.samples[i]!;
        if (sample.btC == null) continue;
        const row = byT.get(sample.tSeconds) ?? {
          tSeconds: sample.tSeconds,
          tLabel: formatMmSs(sample.tSeconds),
        };
        row[key] = sample.btC;
        byT.set(sample.tSeconds, row);
      }
    });
    return [...byT.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, row]) => row);
  }, [series]);

  function toggle(id: string) {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 6) return prev;
      return [...prev, id];
    });
  }

  async function runOverlay() {
    if (selected.length < 2) {
      setError("请至少选择 2 条有曲线的批次（最多 6 条）。");
      return;
    }
    setBusy(true);
    setError(null);
    setSeries(null);
    try {
      const loaded: Series[] = [];
      for (const id of selected) {
        const opt = batches.find((b) => b.id === id);
        const res = await fetch(`/api/roast-batches/${id}/curve?latest=1`);
        const json = await res.json();
        if (!res.ok || !json.ok) {
          setError(
            explainDomainError(json.error?.code, json.error?.message) ||
              explainHttpFailure(res.status),
          );
          return;
        }
        const run = json.value as {
          samples?: RoastSample[];
          isDemo?: boolean;
        } | null;
        if (!run?.samples?.length) {
          setError(
            `批次 ${opt?.batchCode ?? id} 尚无曲线。请先导入 Artisan / Cropster 曲线后再叠加。`,
          );
          return;
        }
        loaded.push({
          id,
          batchCode: opt?.batchCode ?? id,
          isDemo: Boolean(run.isDemo || opt?.isDemo),
          samples: run.samples,
        });
      }
      setSeries(loaded);
    } catch {
      setError("网络不可用，无法加载曲线");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <Toolbar
        title="曲线对比"
        description="叠加 2–6 条批次的豆温（BT）曲线，便于对照走势；不展示机密参数。"
      >
        <button
          type="button"
          disabled={busy || selected.length < 2}
          onClick={() => void runOverlay()}
          className={cn(
            buttonVariants({ size: "lg" }),
            "min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover disabled:opacity-60",
          )}
        >
          {busy ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              加载中…
            </span>
          ) : (
            "叠加曲线"
          )}
        </button>
      </Toolbar>

      {error ? (
        <FormAlert tone="danger" title="无法叠加">
          {error}
        </FormAlert>
      ) : null}

      {batches.length < 2 ? (
        <EmptyState
          title="批次不足"
          description="至少需要 2 个烘焙批次才能对比曲线。"
        />
      ) : (
        <ul className="grid gap-0 border border-border sm:grid-cols-2">
          {batches.map((b) => {
            const on = selected.includes(b.id);
            const tone = roastStatusTone(b.status as RoastBatchStatus);
            return (
              <li key={b.id} className="border-b border-border sm:odd:border-r">
                <button
                  type="button"
                  onClick={() => toggle(b.id)}
                  className={cn(
                    "flex min-h-12 w-full items-center justify-between gap-3 px-3 py-3 text-left text-sm",
                    on ? "bg-primary/10" : "hover:bg-bg-subtle",
                  )}
                  aria-pressed={on}
                >
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="font-medium tabular-nums text-foreground">
                      {b.batchCode}
                    </span>
                    <StatusChip
                      label={
                        ROAST_STATUS_LABEL[b.status as RoastBatchStatus] ??
                        b.status
                      }
                      tone={
                        tone === "ok"
                          ? "pass"
                          : tone === "warning"
                            ? "warn"
                            : tone === "danger"
                              ? "hold"
                              : "neutral"
                      }
                    />
                    {b.isDemo ? <DemoBadge /> : null}
                  </span>
                  <span className="shrink-0 text-xs text-text-tertiary">
                    {on ? "已选" : "选择"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {busy && !series ? (
        <div
          className="h-64 animate-pulse border border-border bg-bg-subtle"
          aria-busy="true"
          aria-label="曲线加载中"
        />
      ) : null}

      {series && chartData.length > 0 ? (
        <section className="border border-border bg-bg-elevated p-3 md:p-4" aria-label="叠加图">
          <div className="mb-3 flex flex-wrap gap-2">
            {series.map((s, i) => (
              <span key={s.id} className="inline-flex items-center gap-2 text-xs">
                <span
                  className="inline-block size-2.5 rounded-sm"
                  style={{ background: colors[i] }}
                  aria-hidden
                />
                <span className="tabular-nums text-foreground">{s.batchCode}</span>
                {s.isDemo ? <DemoBadge /> : null}
              </span>
            ))}
          </div>
          <div className="w-full overflow-x-auto">
            <LineChart width={920} height={360} data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
              <CartesianGrid stroke={readCssVar("--border", "#d4d0c6")} strokeDasharray="3 3" />
              <XAxis
                dataKey="tSeconds"
                type="number"
                tickFormatter={(v) => formatMmSs(Number(v))}
                stroke={readCssVar("--text-tertiary", "#6b645b")}
                tick={{ fontSize: 11 }}
              />
              <YAxis
                domain={[80, "auto"]}
                unit="°"
                stroke={readCssVar("--text-tertiary", "#6b645b")}
                tick={{ fontSize: 11 }}
                width={42}
              />
              <Tooltip
                labelFormatter={(v) => formatMmSs(Number(v))}
                formatter={(value, name) => {
                  const idx = SERIES_KEYS.indexOf(name as (typeof SERIES_KEYS)[number]);
                  const label = idx >= 0 ? series[idx]?.batchCode ?? name : name;
                  return [`${Number(value).toFixed(1)}°`, label];
                }}
              />
              <Legend
                formatter={(value) => {
                  const idx = SERIES_KEYS.indexOf(value as (typeof SERIES_KEYS)[number]);
                  return idx >= 0 ? series[idx]?.batchCode ?? value : value;
                }}
              />
              {series.map((_, i) => (
                <Line
                  key={SERIES_KEYS[i]}
                  type="monotone"
                  dataKey={SERIES_KEYS[i]}
                  name={SERIES_KEYS[i]}
                  stroke={colors[i]}
                  dot={false}
                  strokeWidth={2}
                  isAnimationActive={false}
                  connectNulls
                />
              ))}
            </LineChart>
          </div>
        </section>
      ) : null}
    </div>
  );
}

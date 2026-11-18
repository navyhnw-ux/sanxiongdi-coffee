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
import type { RoastSample, RoRPoint } from "@/domain/types";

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
  rorPoints: RoRPoint[];
};

const SERIES_DASH = ["0", "6 4", "2 3", "8 3 2 3", "1 4", "10 4 2 4"] as const;
const SERIES_OPACITY = [1, 0.88, 0.76, 0.92, 0.8, 0.7] as const;

function formatMmSs(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

function subscribeNoop() {
  return () => {};
}

function metricKey(kind: "bt" | "et" | "ror", idx: number) {
  return `${kind}${idx}`;
}

export function CurveOverlayPanel({
  batches,
  initialSelected = [],
}: {
  batches: BatchOption[];
  initialSelected?: string[];
}) {
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const known = new Set(batches.map((batch) => batch.id));
  const [selected, setSelected] = useState<string[]>(
    initialSelected.filter((id) => known.has(id)),
  );
  const [series, setSeries] = useState<Series[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showBt, setShowBt] = useState(true);
  const [showEt, setShowEt] = useState(false);
  const [showRor, setShowRor] = useState(false);

  const colors = useMemo(() => {
    if (!mounted) {
      return {
        bt: "#1f4e40",
        et: "#9a4e24",
        ror: "#2f5f7a",
        border: "#d4d0c6",
        tick: "#6b645b",
      };
    }
    return {
      bt: readCssVar("--curve-bt", "#1f4e40"),
      et: readCssVar("--curve-et", "#9a4e24"),
      ror: readCssVar("--curve-ror", "#2f5f7a"),
      border: readCssVar("--border", "#d4d0c6"),
      tick: readCssVar("--text-tertiary", "#6b645b"),
    };
  }, [mounted]);

  const chartData = useMemo(() => {
    if (!series?.length) return [];
    const byT = new Map<number, Record<string, number | string>>();

    series.forEach((s, idx) => {
      const step = s.samples.length > 500 ? 2 : 1;
      for (let i = 0; i < s.samples.length; i += step) {
        const sample = s.samples[i]!;
        const row = byT.get(sample.tSeconds) ?? {
          tSeconds: sample.tSeconds,
          tLabel: formatMmSs(sample.tSeconds),
        };
        if (sample.btC != null) row[metricKey("bt", idx)] = sample.btC;
        if (sample.etC != null) row[metricKey("et", idx)] = sample.etC;
        byT.set(sample.tSeconds, row);
      }
      for (const p of s.rorPoints) {
        if (p.valueCPerMin == null) continue;
        const row = byT.get(p.tSeconds) ?? {
          tSeconds: p.tSeconds,
          tLabel: formatMmSs(p.tSeconds),
        };
        row[metricKey("ror", idx)] = p.valueCPerMin;
        byT.set(p.tSeconds, row);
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
          rorPoints?: RoRPoint[];
          isDemo?: boolean;
        } | null;
        if (!run?.samples?.length) {
          setError(
            `批次 ${opt?.batchCode ?? id} 尚无曲线。请先导入曲线后再叠加。`,
          );
          return;
        }
        loaded.push({
          id,
          batchCode: opt?.batchCode ?? id,
          isDemo: Boolean(opt?.isDemo),
          samples: run.samples,
          rorPoints: run.rorPoints ?? [],
        });
      }
      setSeries(loaded);
    } catch {
      setError("网络不可用，无法加载曲线");
    } finally {
      setBusy(false);
    }
  }

  const hasTempAxis = showBt || showEt;
  const hasRorAxis = showRor;

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
      <Toolbar
        title="曲线对比"
        description="叠加 2–6 条批次曲线。默认显示豆温（BT）；可随时打开环境温（ET）与升温速率（RoR）。不展示机密参数。"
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

      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label="曲线通道"
      >
        {(
          [
            { key: "bt", label: "BT", on: showBt, set: setShowBt, swatch: "bg-curve-bt" },
            { key: "et", label: "ET", on: showEt, set: setShowEt, swatch: "bg-curve-et" },
            { key: "ror", label: "RoR", on: showRor, set: setShowRor, swatch: "bg-curve-ror" },
          ] as const
        ).map((ch) => (
          <button
            key={ch.key}
            type="button"
            aria-pressed={ch.on}
            onClick={() => ch.set(!ch.on)}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors",
              ch.on
                ? "border-border-strong bg-primary/10 text-foreground"
                : "border-border bg-bg-elevated text-text-secondary hover:bg-bg-subtle",
            )}
          >
            <span className={cn("size-2.5 rounded-sm", ch.swatch)} aria-hidden />
            {ch.label}
          </button>
        ))}
        <p className="text-xs text-text-tertiary">
          多批次用线型与透明度区分；同色系对应同一通道。
        </p>
      </div>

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
        <section
          className="border border-border bg-bg-elevated p-3 md:p-4"
          aria-label="叠加图"
        >
          {!showBt && !showEt && !showRor ? (
            <p className="py-8 text-center text-sm text-text-secondary">
              请至少打开一个通道（BT / ET / RoR）。
            </p>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap gap-3">
                {series.map((s, i) => (
                  <span
                    key={s.id}
                    className="inline-flex items-center gap-2 text-xs"
                  >
                    <span
                      className="inline-block h-0.5 w-6"
                      style={{
                        background: colors.bt,
                        opacity: SERIES_OPACITY[i],
                        borderTop:
                          SERIES_DASH[i] === "0"
                            ? undefined
                            : `2px dashed ${colors.bt}`,
                      }}
                      aria-hidden
                    />
                    <span className="tabular-nums text-foreground">
                      {s.batchCode}
                    </span>
                    {s.isDemo ? <DemoBadge /> : null}
                  </span>
                ))}
              </div>
              <div className="w-full overflow-x-auto">
                <LineChart
                  width={920}
                  height={360}
                  data={chartData}
                  margin={{ top: 8, right: hasRorAxis ? 48 : 12, left: 0, bottom: 8 }}
                >
                  <CartesianGrid
                    stroke={colors.border}
                    strokeDasharray="3 3"
                  />
                  <XAxis
                    dataKey="tSeconds"
                    type="number"
                    tickFormatter={(v) => formatMmSs(Number(v))}
                    stroke={colors.tick}
                    tick={{ fontSize: 11 }}
                  />
                  {hasTempAxis ? (
                    <YAxis
                      yAxisId="temp"
                      domain={[80, "auto"]}
                      unit="°"
                      stroke={colors.tick}
                      tick={{ fontSize: 11 }}
                      width={42}
                    />
                  ) : null}
                  {hasRorAxis ? (
                    <YAxis
                      yAxisId="ror"
                      orientation="right"
                      domain={["auto", "auto"]}
                      unit="°/m"
                      stroke={colors.ror}
                      tick={{ fontSize: 11 }}
                      width={48}
                    />
                  ) : null}
                  <Tooltip
                    labelFormatter={(v) => formatMmSs(Number(v))}
                    formatter={(value, name) => {
                      const key = String(name);
                      const kind = key.startsWith("bt")
                        ? "BT"
                        : key.startsWith("et")
                          ? "ET"
                          : "RoR";
                      const idx = Number(key.replace(/^(bt|et|ror)/, ""));
                      const batch = series[idx]?.batchCode ?? key;
                      const unit = kind === "RoR" ? "°/min" : "°";
                      return [
                        `${Number(value).toFixed(1)}${unit}`,
                        `${batch} · ${kind}`,
                      ];
                    }}
                  />
                  <Legend
                    formatter={(value) => {
                      const key = String(value);
                      const kind = key.startsWith("bt")
                        ? "BT"
                        : key.startsWith("et")
                          ? "ET"
                          : "RoR";
                      const idx = Number(key.replace(/^(bt|et|ror)/, ""));
                      return `${series[idx]?.batchCode ?? value} · ${kind}`;
                    }}
                  />
                  {showBt
                    ? series.map((_, i) => (
                        <Line
                          key={metricKey("bt", i)}
                          yAxisId="temp"
                          type="monotone"
                          dataKey={metricKey("bt", i)}
                          name={metricKey("bt", i)}
                          stroke={colors.bt}
                          strokeOpacity={SERIES_OPACITY[i]}
                          strokeDasharray={
                            SERIES_DASH[i] === "0" ? undefined : SERIES_DASH[i]
                          }
                          dot={false}
                          strokeWidth={2}
                          isAnimationActive={false}
                          connectNulls
                        />
                      ))
                    : null}
                  {showEt
                    ? series.map((_, i) => (
                        <Line
                          key={metricKey("et", i)}
                          yAxisId="temp"
                          type="monotone"
                          dataKey={metricKey("et", i)}
                          name={metricKey("et", i)}
                          stroke={colors.et}
                          strokeOpacity={SERIES_OPACITY[i]}
                          strokeDasharray={
                            SERIES_DASH[i] === "0" ? undefined : SERIES_DASH[i]
                          }
                          dot={false}
                          strokeWidth={1.75}
                          isAnimationActive={false}
                          connectNulls
                        />
                      ))
                    : null}
                  {showRor
                    ? series.map((_, i) => (
                        <Line
                          key={metricKey("ror", i)}
                          yAxisId="ror"
                          type="monotone"
                          dataKey={metricKey("ror", i)}
                          name={metricKey("ror", i)}
                          stroke={colors.ror}
                          strokeOpacity={SERIES_OPACITY[i]}
                          strokeDasharray={
                            SERIES_DASH[i] === "0" ? undefined : SERIES_DASH[i]
                          }
                          dot={false}
                          strokeWidth={1.5}
                          isAnimationActive={false}
                          connectNulls
                        />
                      ))
                    : null}
                </LineChart>
              </div>
            </>
          )}
        </section>
      ) : null}
    </div>
  );
}

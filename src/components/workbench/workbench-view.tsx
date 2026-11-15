"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Beaker,
  ChevronUp,
  Flame,
  Leaf,
  Package,
  Plus,
  Truck,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DemoBadge } from "@/components/ui/demo-badge";
import { MetricBlock } from "@/components/ui/metric-block";
import { PanelCard } from "@/components/ui/panel-card";
import { StatusChip } from "@/components/ui/status-chip";
import { buttonVariants } from "@/components/ui/button";
import {
  WB_ALERTS,
  WB_BATCH_STAGES,
  WB_METRICS,
  WB_TODOS,
  WB_TREND_7D,
} from "@/data/workbench-demo";
import { cn } from "@/lib/utils";

const QUICK = [
  { href: "/production/roasts/new", label: "新建烘焙", icon: Flame },
  { href: "/production/cupping/new", label: "登记杯测", icon: Beaker },
  { href: "/inventory/receipts/new", label: "新增入库", icon: Leaf },
  { href: "/commerce/shipments", label: "处理出库", icon: Truck },
];

function StageStrip({
  stages,
  activeIndex,
}: {
  stages: string[];
  activeIndex: number;
}) {
  return (
    <ol className="flex flex-wrap items-center gap-1" aria-label="所在环节">
      {stages.map((s, i) => (
        <li key={s} className="flex items-center gap-1">
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[11px]",
              i === activeIndex
                ? "bg-primary text-text-on-primary"
                : i < activeIndex
                  ? "bg-status-pass-bg text-status-pass"
                  : "bg-status-idle-bg text-status-idle",
            )}
          >
            {s}
          </span>
          {i < stages.length - 1 ? (
            <span className="text-border-strong" aria-hidden>
              ·
            </span>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function TrendChart({ range }: { range: "7d" | "30d" }) {
  const data = useMemo(() => {
    if (range === "7d") return WB_TREND_7D;
    const extra = Array.from({ length: 23 }, (_, i) => {
      const src = WB_TREND_7D[i % WB_TREND_7D.length]!;
      return {
        day: `10/${String(17 + i).padStart(2, "0")}`,
        yieldKg: Math.round(src.yieldKg * (0.85 + (i % 5) * 0.03)),
        lossKg: Number((src.lossKg * 0.9).toFixed(1)),
      };
    });
    return [...extra, ...WB_TREND_7D];
  }, [range]);

  const highlight = data.reduce(
    (best, p, i) => (p.yieldKg > (data[best]?.yieldKg ?? 0) ? i : best),
    0,
  );

  return (
    <div className="h-[160px] w-full md:h-[140px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="3 3" />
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
            formatter={(v, name) => [
              `${v} kg`,
              name === "yieldKg" ? "下豆产量" : "损耗",
            ]}
          />
          <Bar dataKey="yieldKg" name="yieldKg" radius={[4, 4, 0, 0]}>
            {data.map((_, i) => (
              <Cell
                key={i}
                fill="var(--primary)"
                fillOpacity={i === highlight ? 1 : 0.28}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function MobileMetricStrip() {
  const items = [
    {
      label: "今日烘焙",
      value: WB_METRICS.roastToday.value,
      unit: WB_METRICS.roastToday.unit,
      tone: "pass" as const,
    },
    {
      label: "生豆",
      value: WB_METRICS.greenOnHand.value,
      unit: "kg",
      tone: "pass" as const,
    },
    {
      label: "隔离",
      value: WB_METRICS.holdKg.value,
      unit: "kg",
      tone: "hold" as const,
    },
  ];
  return (
    <div
      className="grid grid-cols-3 gap-2 md:hidden"
      data-testid="mobile-metric-strip"
    >
      {items.map((m) => (
        <div
          key={m.label}
          className="rounded-lg border border-border bg-bg-elevated px-2 py-2.5 text-center"
        >
          <p className="truncate text-[10px] font-medium text-text-tertiary">
            {m.label}
          </p>
          <p className="mt-0.5 flex items-baseline justify-center gap-0.5">
            <span
              className={cn(
                "font-num text-xl tabular-nums leading-none",
                m.tone === "hold" ? "text-status-hold" : "text-foreground",
              )}
            >
              {m.value}
            </span>
            <span className="text-[10px] text-text-tertiary">{m.unit}</span>
          </p>
        </div>
      ))}
    </div>
  );
}

export function WorkbenchView() {
  const [range, setRange] = useState<"7d" | "30d">("7d");
  const [quickOpen, setQuickOpen] = useState(false);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 pb-[calc(4.25rem+var(--mobile-bottom-nav-clearance))] md:gap-6 md:pb-4">
      <div className="flex flex-col gap-4 md:gap-6">
        {/* Header */}
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium tracking-wide text-text-tertiary">
              今日 · 工作室入口
            </p>
            <h1 className="font-display mt-1 text-3xl font-extralight tracking-tight text-foreground md:text-5xl">
              工作台
            </h1>
            <p className="mt-1 max-w-xl text-sm text-text-secondary md:block">
              <span className="md:inline">今天要做什么、哪些事要处理、每批豆子现在在哪。</span>
            </p>
          </div>
          <DemoBadge />
        </header>

        <MobileMetricStrip />

        {/* Desktop metrics */}
        <div className="hidden gap-4 md:grid md:grid-cols-3">
          <MetricBlock
            label="今日烘焙"
            value={WB_METRICS.roastToday.value}
            unit={WB_METRICS.roastToday.unit}
            delta={WB_METRICS.roastToday.delta}
            deltaTone="pass"
            icon={<Flame className="size-4" />}
          />
          <MetricBlock
            label="生豆在手"
            value={WB_METRICS.greenOnHand.value}
            fraction="0"
            unit="kg"
            delta={WB_METRICS.greenOnHand.delta}
            icon={<Package className="size-4" />}
          />
          <MetricBlock
            label="隔离重量"
            value={WB_METRICS.holdKg.value}
            fraction="0"
            unit="kg"
            delta={WB_METRICS.holdKg.delta}
            deltaTone="hold"
            icon={<AlertTriangle className="size-4" />}
          />
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <PanelCard
            title="今日待办"
            description="烘焙 · 杯测 · 放行 · 出库"
            action={
              <Link
                href="/production/roasts"
                className="text-sm text-primary hover:underline"
              >
                全部
              </Link>
            }
          >
            <ul className="divide-y divide-border">
              {WB_TODOS.map((t) => (
                <li key={t.id}>
                  <Link
                    href={t.href}
                    className="flex min-h-11 items-center justify-between gap-3 py-2.5 transition-colors hover:bg-bg-subtle/60 md:min-h-14 md:py-3"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">{t.title}</p>
                      <p className="mt-0.5 truncate text-sm text-text-secondary">
                        {t.detail}
                      </p>
                    </div>
                    <StatusChip
                      label={
                        t.tone === "warn"
                          ? "待处理"
                          : t.tone === "hold"
                            ? "异常"
                            : "查看"
                      }
                      tone={
                        t.tone === "warn"
                          ? "warn"
                          : t.tone === "hold"
                            ? "hold"
                            : "idle"
                      }
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </PanelCard>

          <PanelCard title="预警与异常" description="库存阈值 · 隔离追溯">
            <ul className="space-y-3">
              {WB_ALERTS.map((a) => (
                <li key={a.id}>
                  <Link
                    href={a.href}
                    className={cn(
                      "flex min-h-11 flex-col justify-center rounded-lg border px-3 py-3 md:min-h-14",
                      a.kind === "hold"
                        ? "border-status-hold/40 bg-status-hold-bg/50"
                        : "border-border bg-background",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <span className="font-medium text-foreground">
                        {a.title}
                      </span>
                      {a.kind === "hold" ? (
                        <StatusChip label="隔离" tone="hold" />
                      ) : (
                        <StatusChip label="库存" tone="warn" />
                      )}
                    </span>
                    <span className="mt-1 text-sm text-text-secondary">
                      {a.detail}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </PanelCard>
        </div>

        <PanelCard
          title="批次所在环节"
          description="紧凑流程条 · 点批次进入对应页面"
        >
          <ul className="divide-y divide-border">
            {WB_BATCH_STAGES.map((b) => (
              <li
                key={b.id}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <Link
                  href={b.href}
                  className="font-mono-id min-h-11 text-sm font-medium tabular-nums text-foreground hover:underline"
                >
                  {b.code}
                </Link>
                <StageStrip stages={b.stages} activeIndex={b.stageIndex} />
              </li>
            ))}
          </ul>
        </PanelCard>

        <PanelCard
          title="近七日产量"
          description="口径：下豆产量 kg；损耗 = 领料 − 下豆（演示）"
          action={
            <div className="flex rounded-full border border-border p-0.5">
              {(["7d", "30d"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  className={cn(
                    "min-h-9 rounded-full px-3 text-xs font-medium",
                    range === r
                      ? "bg-primary text-text-on-primary"
                      : "text-text-secondary hover:bg-bg-subtle",
                  )}
                >
                  {r === "7d" ? "近 7 天" : "近 30 天"}
                </button>
              ))}
            </div>
          }
        >
          <TrendChart range={range} />
          <p className="mt-2 text-xs text-text-tertiary">
            深色柱为产量最高日。损耗系列可在后续版本叠加。
          </p>
        </PanelCard>

        <div className="hidden flex-wrap gap-2 md:flex">
          {QUICK.map((q) => (
            <Link
              key={q.href}
              href={q.href}
              className={cn(
                buttonVariants({ size: "lg" }),
                "min-h-11 gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-text-on-primary hover:bg-primary-hover",
              )}
            >
              <q.icon className="size-4" />
              {q.label}
            </Link>
          ))}
          <Link
            href="/production/flow"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "min-h-11 rounded-lg px-4 text-sm",
            )}
          >
            打开流程图
          </Link>
        </div>
      </div>

      {/* Mobile: 单一主操作，展开后显示其余 */}
      <div
        className="fixed inset-x-0 z-20 md:hidden"
        style={{
          bottom: "var(--mobile-bottom-nav-clearance)",
        }}
      >
        {quickOpen ? (
          <div className="border-t border-border bg-bg-elevated px-3 pb-2 pt-2 shadow-[0_-8px_24px_rgb(36_30_25/0.06)]">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-medium text-text-secondary">快捷操作</p>
              <button
                type="button"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-text-secondary"
                onClick={() => setQuickOpen(false)}
                aria-label="收起快捷操作"
              >
                <X className="size-5" />
              </button>
            </div>
            <ul className="grid grid-cols-2 gap-2">
              {QUICK.map((q) => (
                <li key={q.href}>
                  <Link
                    href={q.href}
                    className="flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-medium text-primary"
                    onClick={() => setQuickOpen(false)}
                  >
                    <q.icon className="size-4 shrink-0" />
                    {q.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="flex justify-end px-4 pb-2 pt-1">
            <button
              type="button"
              onClick={() => setQuickOpen(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-text-on-primary shadow-sm"
              aria-expanded={false}
              aria-label="打开快捷操作"
            >
              <Plus className="size-4" />
              新建烘焙
              <ChevronUp className="size-3.5 opacity-80" aria-hidden />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

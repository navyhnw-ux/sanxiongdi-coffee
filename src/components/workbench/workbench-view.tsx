"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Beaker,
  Flame,
  Leaf,
  Package,
  Truck,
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
    // 30 日演示：重复扩展并衰减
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

export function WorkbenchView() {
  const [range, setRange] = useState<"7d" | "30d">("7d");

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 pb-4 md:gap-6">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-wide text-text-tertiary">
            今日 · 工作室入口
          </p>
          <h1 className="font-display mt-1 text-4xl font-extralight tracking-tight text-foreground md:text-5xl">
            工作台
          </h1>
          <p className="mt-1 max-w-xl text-sm text-text-secondary">
            今天要做什么、哪些事要处理、每批豆子现在在哪。
          </p>
        </div>
        <DemoBadge />
      </header>

      {/* Mobile: key metrics on top */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 md:hidden">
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
          icon={<Leaf className="size-4" />}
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
        {/* Todos */}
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
                  className="flex min-h-14 items-center justify-between gap-3 py-3 transition-colors hover:bg-bg-subtle/60"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{t.title}</p>
                    <p className="mt-0.5 text-sm text-text-secondary">{t.detail}</p>
                  </div>
                  <StatusChip
                    label={
                      t.tone === "warn"
                        ? "待处理"
                        : t.tone === "hold"
                          ? "异常"
                          : "查看"
                    }
                    tone={t.tone === "warn" ? "warn" : t.tone === "hold" ? "hold" : "idle"}
                  />
                </Link>
              </li>
            ))}
          </ul>
        </PanelCard>

        {/* Alerts */}
        <PanelCard title="预警与异常" description="库存阈值 · 隔离追溯">
          <ul className="space-y-3">
            {WB_ALERTS.map((a) => (
              <li key={a.id}>
                <Link
                  href={a.href}
                  className={cn(
                    "flex min-h-14 flex-col justify-center rounded-lg border px-3 py-3",
                    a.kind === "hold"
                      ? "border-status-hold/40 bg-status-hold-bg/50"
                      : "border-border bg-background",
                  )}
                >
                  <span className="flex items-center gap-2">
                    <span className="font-medium text-foreground">{a.title}</span>
                    {a.kind === "hold" ? (
                      <StatusChip label="隔离" tone="hold" />
                    ) : (
                      <StatusChip label="库存" tone="warn" />
                    )}
                  </span>
                  <span className="mt-1 text-sm text-text-secondary">{a.detail}</span>
                </Link>
              </li>
            ))}
          </ul>
        </PanelCard>
      </div>

      {/* Batch stages */}
      <PanelCard
        title="批次所在环节"
        description="紧凑流程条 · 点批次进入对应页面"
      >
        <ul className="divide-y divide-border">
          {WB_BATCH_STAGES.map((b) => (
            <li key={b.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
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

      {/* Trend */}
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

      {/* Desktop quick actions in-card; mobile sticky bottom */}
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

      {/* Mobile bottom quick actions */}
      <nav
        className="fixed inset-x-0 bottom-[calc(var(--mobile-bottom-nav-clearance)-0.25rem)] z-20 border-t border-border bg-bg-elevated/95 px-3 py-2 backdrop-blur md:hidden"
        aria-label="快捷操作"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-4 gap-1">
          {QUICK.map((q) => (
            <li key={q.href}>
              <Link
                href={q.href}
                className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] text-primary"
              >
                <q.icon className="size-5" />
                {q.label.replace(/新建|登记|新增|处理/, "")}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="h-16 md:hidden" aria-hidden />
    </div>
  );
}

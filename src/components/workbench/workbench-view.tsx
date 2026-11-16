"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, Flame, Leaf, Beaker, ShoppingCart } from "lucide-react";
import { DemoBadge } from "@/components/ui/demo-badge";
import { StatusChip } from "@/components/ui/status-chip";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  DEMO_WORKBENCH_SNAPSHOT,
  liveUnavailableSnapshot,
  type WorkbenchSnapshot,
} from "@/data/workbench-fixture";
import { cn } from "@/lib/utils";
import { formatDateZh } from "@/lib/format";

const SECONDARY_ACTIONS = [
  { href: "/inventory/receipts/new", label: "生豆入库", icon: Leaf },
  { href: "/production/cupping/new", label: "新建杯测", icon: Beaker },
  { href: "/commerce/orders/new", label: "新建订单", icon: ShoppingCart },
] as const;

function SummaryStrip({
  snapshot,
}: {
  snapshot: WorkbenchSnapshot;
}) {
  const items = [
    {
      label: "今日烘焙",
      value: snapshot.summary.pendingRoasts,
      unit: "批",
    },
    {
      label: "待杯测",
      value: snapshot.summary.pendingCuppings,
      unit: "批",
    },
    {
      label: "待处理",
      value: snapshot.inbox.length,
      unit: "项",
    },
    {
      label: "待发货",
      value: snapshot.summary.pendingShipments,
      unit: "单",
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden border border-border bg-border sm:grid-cols-4">
      {items.map((item) => (
        <div
          key={item.label}
          className="bg-background px-3 py-3 sm:px-4"
        >
          <p className="text-xs text-text-tertiary">{item.label}</p>
          <p className="mt-1 flex items-baseline gap-1">
            <span className="font-num text-xl tabular-nums text-foreground md:text-2xl">
              {item.value}
            </span>
            <span className="text-xs text-text-tertiary">{item.unit}</span>
          </p>
        </div>
      ))}
    </div>
  );
}

function ProductionTable({ rows }: { rows: WorkbenchSnapshot["production"] }) {
  if (rows.length === 0) {
    return (
      <EmptyState
        title="今日暂无生产批次"
        description="可以从「开始烘焙」新建草稿批次。"
      />
    );
  }
  return (
    <>
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[36rem] border-collapse text-sm">
          <thead className="border-b border-border text-left text-xs text-text-tertiary">
            <tr>
              <th className="px-0 py-2 font-medium">批次</th>
              <th className="px-2 py-2 font-medium">豆款 / 配方</th>
              <th className="px-2 py-2 font-medium">生豆 Lot</th>
              <th className="px-2 py-2 font-medium text-right">投豆</th>
              <th className="px-0 py-2 font-medium text-right">状态</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-bg-subtle/50">
                <td className="py-2.5 pr-2">
                  <Link
                    href={row.href}
                    className="font-mono-id min-h-11 inline-flex items-center tabular-nums font-medium text-foreground hover:underline"
                  >
                    {row.batchCode}
                  </Link>
                </td>
                <td className="px-2 py-2.5 text-text-secondary">
                  {row.beanOrRecipe}
                </td>
                <td className="px-2 py-2.5 tabular-nums text-text-tertiary">
                  {row.greenLotCode}
                </td>
                <td className="px-2 py-2.5 text-right tabular-nums">
                  {row.chargeGrams == null
                    ? "—"
                    : `${row.chargeGrams.toLocaleString("zh-CN")} g`}
                </td>
                <td className="py-2.5 pl-2 text-right">
                  <StatusChip
                    label={row.statusLabel}
                    tone={
                      row.statusTone === "pass"
                        ? "pass"
                        : row.statusTone === "warn"
                          ? "warn"
                          : row.statusTone === "hold"
                            ? "hold"
                            : "idle"
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-border lg:hidden">
        {rows.map((row) => (
          <li key={row.id}>
            <Link
              href={row.href}
              className="flex min-h-14 flex-col justify-center gap-1 py-3"
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-mono-id text-sm font-medium tabular-nums">
                  {row.batchCode}
                </span>
                <StatusChip
                  label={row.statusLabel}
                  tone={
                    row.statusTone === "pass"
                      ? "pass"
                      : row.statusTone === "warn"
                        ? "warn"
                        : row.statusTone === "hold"
                          ? "hold"
                          : "idle"
                  }
                />
              </span>
              <span className="truncate text-sm text-text-secondary">
                {row.beanOrRecipe}
              </span>
              <span className="text-xs text-text-tertiary tabular-nums">
                {row.greenLotCode}
                {row.chargeGrams != null
                  ? ` · ${row.chargeGrams.toLocaleString("zh-CN")} g`
                  : ""}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export function WorkbenchView() {
  const [snapshot, setSnapshot] = useState<WorkbenchSnapshot | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setSnapshot(null);
      try {
        const res = await fetch("/api/studio/sync");
        const json = await res.json();
        if (cancelled) return;
        if (!json.ok) {
          setSnapshot({
            ...liveUnavailableSnapshot(),
            loadState: "error",
            errorMessage: "无法读取工作室同步状态",
          });
          return;
        }
        const mode = json.value?.mode as string | undefined;
        if (mode === "local" || !mode) {
          setSnapshot(DEMO_WORKBENCH_SNAPSHOT);
          return;
        }
        // 云端：尚无工作台真实聚合 API → 正确「未接入」
        setSnapshot(
          liveUnavailableSnapshot(
            json.value?.studioName ?? "未选择工作室",
          ),
        );
      } catch {
        if (!cancelled) {
          setSnapshot({
            ...liveUnavailableSnapshot(),
            loadState: "error",
            errorMessage: "网络异常，工作台暂不可用",
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!snapshot) {
    return (
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-4">
        <div className="h-8 w-40 animate-pulse rounded bg-border/60" />
        <div className="h-20 animate-pulse rounded border border-border bg-border/30" />
        <p className="text-sm text-text-tertiary">加载工作台…</p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5 md:gap-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-tight text-foreground md:text-2xl">
              工作台
            </h1>
            {snapshot.mode === "demo" ? <DemoBadge /> : null}
          </div>
          <p className="mt-1 text-sm text-text-secondary">
            今日生产与经营概览 · {formatDateZh()} · {snapshot.studioLabel}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/production/roasts/new"
            className={cn(
              buttonVariants({ size: "lg" }),
              "inline-flex min-h-11 gap-2 bg-primary px-4 text-sm font-medium text-text-on-primary hover:bg-primary-hover",
            )}
          >
            <Flame className="size-4" aria-hidden />
            开始烘焙
          </Link>
          <div className="relative">
            <button
              type="button"
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "inline-flex min-h-11 gap-1 px-3 text-sm",
              )}
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((v) => !v)}
            >
              更多操作
              <ChevronDown className="size-4 opacity-70" aria-hidden />
            </button>
            {moreOpen ? (
              <ul className="absolute right-0 z-10 mt-1 min-w-[10rem] border border-border bg-bg-elevated py-1 shadow-sm">
                {SECONDARY_ACTIONS.map((a) => (
                  <li key={a.href}>
                    <Link
                      href={a.href}
                      className="flex min-h-11 items-center gap-2 px-3 text-sm text-foreground hover:bg-bg-subtle"
                      onClick={() => setMoreOpen(false)}
                    >
                      <a.icon className="size-4" aria-hidden />
                      {a.label}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      </header>

      {snapshot.loadState === "error" ? (
        <div
          className="border border-status-hold/40 bg-status-hold-bg/40 px-4 py-3 text-sm text-status-hold"
          role="alert"
        >
          {snapshot.errorMessage ?? "加载失败"}
        </div>
      ) : null}

      {snapshot.loadState === "unavailable" ? (
        <EmptyState
          title="尚未接入真实工作台数据"
          description="云端模式下今日批次与待办聚合接口尚未接通。请从侧栏进入生产、库存或经营查看已有台账；离线预览可切换到无云凭据以查看演示工作台。"
        />
      ) : null}

      {snapshot.loadState === "ready" || snapshot.mode === "demo" ? (
        <>
          <SummaryStrip snapshot={snapshot} />

          <div className="flex flex-col-reverse gap-5 lg:grid lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            {/* 手机：待处理在上（col-reverse）；桌面：左侧生产、右侧待办 */}
            <section className="border border-border">
              <div className="flex items-center justify-between border-b border-border px-3 py-2.5 md:px-4">
                <div>
                  <h2 className="text-[15px] font-semibold text-foreground">
                    今日生产
                  </h2>
                  <p className="text-xs text-text-tertiary">
                    批次 · 豆款 · 投豆 · 状态
                  </p>
                </div>
                <Link
                  href="/production/roasts"
                  className="inline-flex min-h-11 items-center text-sm text-primary hover:underline"
                >
                  全部批次
                </Link>
              </div>
              <div className="px-3 py-1 md:px-4">
                <ProductionTable rows={snapshot.production} />
              </div>
            </section>

            <section className="border border-border">
              <div className="border-b border-border px-3 py-2.5 md:px-4">
                <h2 className="text-[15px] font-semibold text-foreground">
                  待处理事项
                </h2>
                <p className="text-xs text-text-tertiary">
                  按阻塞程度排列 · 点进处理入口
                </p>
              </div>
              {snapshot.inbox.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    title="没有待处理事项"
                    description="有异常或待办时会出现在这里。"
                  />
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {snapshot.inbox.map((item) => (
                    <li key={item.id}>
                      <Link
                        href={item.href}
                        className="flex min-h-14 items-center justify-between gap-3 px-3 py-3 md:px-4"
                      >
                        <span className="min-w-0">
                          <span className="block font-medium text-foreground">
                            {item.title}
                          </span>
                          <span className="mt-0.5 block text-xs text-text-tertiary">
                            {item.severity === "warning"
                              ? "需尽快处理，否则可能阻塞出库或放行"
                              : "可稍后处理的经营提醒"}
                          </span>
                        </span>
                        <StatusChip
                          label={
                            item.severity === "warning" ? "待处理" : "提醒"
                          }
                          tone={
                            item.severity === "warning" ? "warn" : "idle"
                          }
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="border border-border">
            <div className="border-b border-border px-3 py-2.5 md:px-4">
              <h2 className="text-[15px] font-semibold text-foreground">
                最近活动
              </h2>
              <p className="text-xs text-text-tertiary">时间 · 对象 · 动作</p>
            </div>
            {snapshot.activities.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title="暂无最近活动"
                  description="完成过账、烘焙或出库后会出现在这里。"
                />
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {snapshot.activities.map((a) => (
                  <li
                    key={a.id}
                    className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm md:px-4"
                  >
                    <time
                      className="tabular-nums text-text-tertiary"
                      dateTime={a.at}
                    >
                      {new Date(a.at).toLocaleString("zh-CN", {
                        month: "2-digit",
                        day: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                        timeZone: "Asia/Shanghai",
                      })}
                    </time>
                    <span className="font-mono-id tabular-nums font-medium">
                      {a.batchCode}
                    </span>
                    <span className="text-text-secondary">{a.action}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

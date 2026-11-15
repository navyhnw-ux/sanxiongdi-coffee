import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { Num } from "@/components/ui/number";
import { StatusChip } from "@/components/ui/status-chip";
import { Toolbar } from "@/components/ui/toolbar";
import {
  DEMO_LABEL,
  demoActivities,
  demoInbox,
  demoTaskSummary,
} from "@/data/demo";
import { formatTimeZh } from "@/lib/format";
import { cn } from "@/lib/utils";

const statusLabel: Record<(typeof demoActivities)[number]["status"], string> = {
  draft: "草稿",
  roasting: "烘焙中",
  awaiting_review: "待补全",
  completed: "已完成",
  posted: "已过账",
};

const statusTone: Record<
  (typeof demoActivities)[number]["status"],
  "hold" | "warn" | "pass" | "neutral"
> = {
  draft: "neutral",
  roasting: "warn",
  awaiting_review: "warn",
  completed: "pass",
  posted: "pass",
};

/** Cropster RI-like: Today's production as dense text rows, not KPI tiles */
const todayProduction = [
  {
    id: "pr-1",
    code: "RB-261114-003",
    profile: "耶加雪菲 · 中浅",
    greenLot: "GR-ET-SD-082",
    weightKg: "1.20",
    status: "awaiting_review" as const,
    href: "/production/roasts",
  },
  {
    id: "pr-2",
    code: "RB-261114-002",
    profile: "曼特宁 · 中深",
    greenLot: "GR-ID-MT-011",
    weightKg: "2.00",
    status: "completed" as const,
    href: "/production/roasts",
  },
  {
    id: "pr-3",
    code: "RB-261114-001",
    profile: "拼配 Espresso",
    greenLot: "BL-ESP-A",
    weightKg: "3.50",
    status: "posted" as const,
    href: "/production/roasts",
  },
];

export function WorkbenchView() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <Toolbar
        title="工作台"
        description="今日生产、异常与最近活动。操作集中在工具栏，不堆 KPI 卡片。"
        className="animate-fade-up"
      >
        <DemoBadge />
        <Link
          href="/production/roasts/new"
          className={cn(
            buttonVariants({ size: "lg" }),
            "min-h-11 rounded-md bg-primary px-4 text-sm font-semibold text-text-on-primary hover:bg-primary-hover",
          )}
        >
          开始烘焙
        </Link>
        <Link
          href="/inventory/receipts/new"
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "min-h-11 rounded-md px-4 text-sm",
          )}
        >
          生豆入库
        </Link>
        <Link
          href="/production/cupping/new"
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "min-h-11 rounded-md px-4 text-sm",
          )}
        >
          新建杯测
        </Link>
      </Toolbar>

      <section
        className="animate-fade-up-delay-1 space-y-3"
        aria-labelledby="today-production"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="today-production"
            className="text-base font-semibold text-foreground"
          >
            今日生产
          </h2>
          <p className="text-xs text-text-tertiary">
            待烘焙{" "}
            <Num size="sm" className="text-text-secondary">
              {demoTaskSummary.pendingRoasts}
            </Num>
            {" · "}
            待杯测{" "}
            <Num size="sm" className="text-text-secondary">
              {demoTaskSummary.pendingCuppings}
            </Num>
            {" · "}
            待发货{" "}
            <Num size="sm" className="text-text-secondary">
              {demoTaskSummary.pendingShipments}
            </Num>
          </p>
        </div>

        {/* Desktop dense table */}
        <div className="hidden overflow-hidden border border-border md:block">
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 bg-bg-subtle text-left text-xs font-semibold text-text-secondary">
              <tr className="border-b border-border">
                <th className="h-9 px-3 font-semibold">批次</th>
                <th className="h-9 px-3 font-semibold">配方 / 档案</th>
                <th className="h-9 px-3 font-semibold">生豆批次</th>
                <th className="h-9 px-3 text-right font-semibold">投豆 kg</th>
                <th className="h-9 px-3 font-semibold">状态</th>
              </tr>
            </thead>
            <tbody>
              {todayProduction.map((row) => (
                <tr
                  key={row.id}
                  className="h-10 border-b border-border last:border-b-0 hover:bg-bg-subtle/80"
                >
                  <td className="px-3">
                    <Link
                      href={row.href}
                      className="font-mono-id font-medium text-foreground hover:underline"
                    >
                      {row.code}
                    </Link>
                  </td>
                  <td className="px-3 text-text-secondary">{row.profile}</td>
                  <td className="px-3 font-mono-id text-text-secondary">
                    {row.greenLot}
                  </td>
                  <td className="px-3 text-right">
                    <Num>{row.weightKg}</Num>
                  </td>
                  <td className="px-3">
                    <StatusChip
                      label={statusLabel[row.status]}
                      tone={statusTone[row.status]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile stacked rows */}
        <ul className="divide-y divide-border border border-border md:hidden">
          {todayProduction.map((row) => (
            <li key={row.id}>
              <Link
                href={row.href}
                className="flex min-h-[52px] items-center gap-3 px-3 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-mono-id text-[15px] font-medium text-foreground">
                    {row.code}
                  </p>
                  <p className="truncate text-sm text-text-secondary">
                    {row.profile}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Num size="lg" className="text-foreground">
                    {row.weightKg}
                    <span className="ml-0.5 text-xs text-text-tertiary">kg</span>
                  </Num>
                  <StatusChip
                    label={statusLabel[row.status]}
                    tone={statusTone[row.status]}
                  />
                </div>
                <ChevronRight className="size-4 text-text-tertiary" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section
        className="animate-fade-up-delay-2 space-y-3"
        aria-labelledby="exceptions"
      >
        <h2 id="exceptions" className="text-base font-semibold text-foreground">
          异常与待办
        </h2>
        <ul className="divide-y divide-border border border-border">
          {demoInbox.map((item) => (
            <li key={item.id}>
              <Link
                href={item.href}
                className="flex min-h-12 items-center gap-3 px-3 py-2.5 text-[15px] transition hover:bg-bg-subtle md:min-h-10 md:text-sm"
              >
                <StatusChip
                  label={item.severity === "warning" ? "待处理" : "提示"}
                  tone={item.severity === "warning" ? "warn" : "neutral"}
                />
                <span className="flex-1 text-foreground">{item.title}</span>
                <ChevronRight className="size-4 text-text-tertiary" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3" aria-labelledby="recent">
        <h2 id="recent" className="text-base font-semibold text-foreground">
          最近活动
        </h2>
        <ul className="divide-y divide-border border border-border">
          {demoActivities.map((activity) => (
            <li
              key={activity.id}
              className="flex flex-col gap-1 px-3 py-3 sm:flex-row sm:items-center sm:justify-between md:min-h-10 md:py-2"
            >
              <div className="min-w-0">
                <p className="font-mono-id text-sm font-medium text-foreground">
                  {activity.batchCode}
                </p>
                <p className="text-sm text-text-secondary">{activity.action}</p>
              </div>
              <div className="flex items-center gap-2 text-xs text-text-tertiary">
                <StatusChip
                  label={statusLabel[activity.status]}
                  tone={statusTone[activity.status]}
                />
                <time dateTime={activity.at} className="font-num tabular-nums">
                  {formatTimeZh(activity.at)}
                </time>
              </div>
            </li>
          ))}
        </ul>
        <p className="text-xs text-text-tertiary">
          列表含 {DEMO_LABEL}，接入真实服务后替换。
        </p>
      </section>
    </div>
  );
}

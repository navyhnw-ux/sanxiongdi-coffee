import Link from "next/link";
import {
  Beaker,
  Coffee,
  PackagePlus,
  ShoppingCart,
  AlertTriangle,
  ChevronRight,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { MetricValue } from "@/components/ui/metric";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  DEMO_LABEL,
  demoActivities,
  demoInbox,
  demoTaskSummary,
} from "@/data/demo";
import { formatTimeZh } from "@/lib/format";
import { cn } from "@/lib/utils";

const quickActions = [
  {
    href: "/production/roasts/new",
    label: "新建烘焙",
    icon: Coffee,
  },
  {
    href: "/inventory/receipts/new",
    label: "生豆入库",
    icon: PackagePlus,
  },
  {
    href: "/production/cupping/new",
    label: "新建杯测",
    icon: Beaker,
  },
  {
    href: "/commerce/orders/new",
    label: "新建订单",
    icon: ShoppingCart,
  },
] as const;

const statusLabel: Record<(typeof demoActivities)[number]["status"], string> = {
  draft: "草稿",
  roasting: "烘焙中",
  awaiting_review: "待补全",
  completed: "已完成",
  posted: "已过账",
};

export function WorkbenchView() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="animate-fade-up flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-3xl tracking-tight text-brand-ink md:text-4xl">
            工作台
          </h1>
          <p className="text-sm text-muted-foreground">
            先看下一步该做什么，再进入生产、库存或经营。
          </p>
        </div>
        <StatusBadge label={DEMO_LABEL} tone="warning" />
      </div>

      <section
        className="animate-fade-up-delay-1 space-y-3 border-b border-border pb-5"
        aria-labelledby="today-overview"
      >
        <h2
          id="today-overview"
          className="text-sm font-medium text-foreground"
        >
          今日概览
        </h2>
        <dl className="grid grid-cols-3 gap-2 md:gap-3">
          <OverviewStat label="待烘焙" value={demoTaskSummary.pendingRoasts} />
          <OverviewStat label="待杯测" value={demoTaskSummary.pendingCuppings} />
          <OverviewStat
            label="待发货"
            value={demoTaskSummary.pendingShipments}
          />
        </dl>
      </section>

      <section
        className="animate-fade-up-delay-2 border-b border-border pb-5"
        aria-labelledby="quick-actions"
      >
        <h2 id="quick-actions" className="sr-only">
          快捷操作
        </h2>
        <div className="grid grid-cols-2 gap-3">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.href}
                href={action.href}
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "min-h-11 justify-start gap-2 border-border bg-surface px-4 text-base",
                )}
              >
                <Icon className="size-5 text-primary" aria-hidden />
                {action.label}
              </Link>
            );
          })}
        </div>
      </section>

      <section
        className="animate-fade-up-delay-3 space-y-3 border-b border-border pb-5"
        aria-labelledby="inbox"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="inbox" className="text-base font-medium text-foreground">
            待处理
          </h2>
          <span className="text-xs text-muted-foreground">
            点击进入对应记录
          </span>
        </div>
        <ul className="divide-y divide-border">
          {demoInbox.map((item) => (
            <li key={item.id}>
              <Link
                href={item.href}
                className="flex min-h-11 items-center gap-3 py-3 text-sm transition hover:text-primary"
              >
                <AlertTriangle
                  className={
                    item.severity === "warning"
                      ? "size-4 shrink-0 text-status-warning"
                      : "size-4 shrink-0 text-muted-foreground"
                  }
                  aria-hidden
                />
                <span className="flex-1">{item.title}</span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3" aria-labelledby="recent">
        <h2 id="recent" className="text-base font-medium text-foreground">
          最近活动
        </h2>
        <ul className="divide-y divide-border">
          {demoActivities.map((activity) => (
            <li
              key={activity.id}
              className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="font-medium text-foreground">
                  {activity.batchCode}
                </p>
                <p className="text-sm text-muted-foreground">
                  {activity.action}
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <StatusBadge
                  label={statusLabel[activity.status]}
                  tone={
                    activity.status === "awaiting_review"
                      ? "warning"
                      : activity.status === "completed" ||
                          activity.status === "posted"
                        ? "ok"
                        : "neutral"
                  }
                />
                <time dateTime={activity.at} className="tabular-nums">
                  {formatTimeZh(activity.at)}
                </time>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function OverviewStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="border border-border bg-surface px-3 py-3 text-center">
      <dt className="text-xs font-semibold text-foreground">{label}</dt>
      <dd className="mt-1">
        <MetricValue size="lg" className="text-brand-primary">
          {value}
        </MetricValue>
      </dd>
    </div>
  );
}

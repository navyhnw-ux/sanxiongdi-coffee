import Link from "next/link";
import {
  Beaker,
  Coffee,
  PackagePlus,
  ShoppingCart,
  AlertTriangle,
  ChevronRight,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { MetricValue } from "@/components/ui/metric";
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
        <div>
          <h1 className="font-display text-3xl tracking-tight text-brand-ink md:text-4xl">
            工作台
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            先看下一步该做什么，再进入生产、库存或经营。
          </p>
        </div>
        <Badge
          variant="outline"
          className="shrink-0 border-warning/40 bg-warning/15 text-warning-foreground"
        >
          {DEMO_LABEL}
        </Badge>
      </div>

      <section
        className="animate-fade-up-delay-1 rounded-xl border border-border/80 bg-card/80 p-4 md:p-5"
        aria-labelledby="today-overview"
      >
        <h2
          id="today-overview"
          className="text-sm font-medium text-muted-foreground"
        >
          今日概览
        </h2>
        <dl className="mt-3 grid grid-cols-3 gap-3">
          <OverviewStat label="待烘焙" value={demoTaskSummary.pendingRoasts} />
          <OverviewStat label="待杯测" value={demoTaskSummary.pendingCuppings} />
          <OverviewStat
            label="待发货"
            value={demoTaskSummary.pendingShipments}
          />
        </dl>
      </section>

      <section
        className="animate-fade-up-delay-2"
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
                  "h-14 justify-start gap-2 border-border bg-card/90 px-4 text-base",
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
        className="animate-fade-up-delay-3 rounded-xl border border-border/80 bg-card/80 p-4 md:p-5"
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
        <ul className="mt-3 divide-y divide-border/70">
          {demoInbox.map((item) => (
            <li key={item.id}>
              <Link
                href={item.href}
                className="flex min-h-12 items-center gap-3 py-3 text-sm transition hover:text-primary"
              >
                <AlertTriangle
                  className={
                    item.severity === "warning"
                      ? "size-4 shrink-0 text-warning"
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

      <section
        className="rounded-xl border border-border/80 bg-card/80 p-4 md:p-5"
        aria-labelledby="recent"
      >
        <h2 id="recent" className="text-base font-medium text-foreground">
          最近活动
        </h2>
        <ul className="mt-3 space-y-3">
          {demoActivities.map((activity) => (
            <li
              key={activity.id}
              className="flex flex-col gap-1 border-b border-border/60 pb-3 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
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
                <Badge variant="secondary">{statusLabel[activity.status]}</Badge>
                <time dateTime={activity.at}>{formatTimeZh(activity.at)}</time>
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
    <div className="rounded-lg border border-border bg-card px-3 py-3 text-center shadow-none">
      <dt className="text-xs font-semibold text-foreground">{label}</dt>
      <dd className="mt-1">
        <MetricValue size="lg" className="text-brand-primary">
          {value}
        </MetricValue>
      </dd>
    </div>
  );
}

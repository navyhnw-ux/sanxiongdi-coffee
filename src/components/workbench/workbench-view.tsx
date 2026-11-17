import Link from "next/link";
import { Beaker, Flame, Leaf, Truck } from "lucide-react";
import type { WorkbenchItem, WorkbenchModel } from "@/domain/efficiency";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/form-alert";
import { StatusChip } from "@/components/ui/status-chip";
import { formatWeightGrams } from "@/lib/format";
import { cn } from "@/lib/utils";

const QUICK = [
  { href: "/production/roasts/new", label: "新建烘焙", icon: Flame },
  { href: "/inventory/receipts/new", label: "采购入库", icon: Leaf },
  { href: "/production/cupping/new", label: "新建杯测", icon: Beaker },
  { href: "/commerce/orders/new", label: "销售出库", icon: Truck },
];

function Count({
  label,
  value,
  href,
}: {
  label: string;
  value: string;
  href?: string;
}) {
  const body = (
    <>
      <dt className="break-words text-xs text-text-secondary">{label}</dt>
      <dd className="min-w-0 break-all font-num text-2xl tabular-nums text-foreground">{value}</dd>
    </>
  );
  if (!href) {
    return <div className="flex min-h-11 min-w-0 flex-col justify-center px-3 py-2">{body}</div>;
  }
  return (
    <Link
      href={href}
      className="flex min-h-11 min-w-0 flex-col justify-center px-3 py-2 hover:bg-bg-subtle"
    >
      {body}
    </Link>
  );
}

function ItemList({
  items,
  emptyTitle,
  emptyDetail,
}: {
  items: WorkbenchItem[];
  emptyTitle: string;
  emptyDetail: string;
}) {
  if (items.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDetail} />;
  }
  return (
    <ul className="min-w-0 divide-y divide-border border border-border">
      {items.map((item) => (
        <li key={item.id}>
          <Link
            href={item.href}
            className="flex min-h-11 min-w-0 items-center justify-between gap-3 px-3 py-2 hover:bg-bg-subtle"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-foreground">{item.title}</span>
              <span className="block truncate text-sm text-text-secondary">
                {item.detail}
              </span>
            </span>
            <StatusChip
              className="shrink-0"
              label={item.tone === "hold" ? "异常" : item.tone === "warn" ? "待处理" : "记录"}
              tone={item.tone === "hold" ? "hold" : item.tone === "warn" ? "warn" : "idle"}
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function WorkbenchView({ model }: { model: WorkbenchModel }) {
  return (
    <div
      className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-6"
      data-testid="workbench"
    >
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl font-extralight tracking-tight text-foreground md:text-4xl">
              工作台
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-text-secondary">
              北京时间 {model.todayKey}。待办、进行中和异常都链到现有记录；没有记录就保持空白。
            </p>
          </div>
        </div>
        <div className="grid min-w-0 grid-cols-2 gap-2 md:grid-cols-4">
          {QUICK.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                buttonVariants({ size: "lg" }),
                "min-h-11 min-w-0 max-w-full justify-start gap-2 whitespace-normal bg-primary text-text-on-primary hover:bg-primary-hover",
              )}
            >
              <item.icon className="size-4" />
              {item.label}
            </Link>
          ))}
        </div>
      </header>

      {model.mode === "signed-out" ? (
        <FormAlert tone="info" title="未登录">
          云端台账不可读，这里不显示猜测的待办或库存。请先
          <Link href="/login" className="mx-1 underline">
            登录
          </Link>
          。
        </FormAlert>
      ) : null}

      {model.mode === "ledger" && model.offline ? (
        <FormAlert tone="info" title="离线台账">
          未连接云端。下面的数字来自本机记录，不是演示填充。
        </FormAlert>
      ) : null}

      {model.demoExcluded > 0 ? (
        <FormAlert tone="info" title="演示记录已排除">
          有 {model.demoExcluded} 条已标演示的杯测或订单，未计入待办和统计。
        </FormAlert>
      ) : null}

      {model.counts ? (
        <dl className="grid min-w-0 grid-cols-2 divide-border border border-border md:grid-cols-5 md:divide-x [&>*]:min-w-0">
          <Count
            label="今日新建批次"
            value={String(model.counts.roastToday)}
            href="/production/roasts"
          />
          <Count
            label="进行中"
            value={String(model.counts.inProgress)}
            href="/production/roasts?status=roasting"
          />
          <Count
            label="异常 / 待补全"
            value={String(model.counts.exceptions)}
            href="/production/roasts?status=awaiting_review"
          />
          <Count
            label="生豆在手"
            value={formatWeightGrams(model.counts.greenOnHandGrams)}
            href="/inventory"
          />
          <Count
            label="隔离"
            value={formatWeightGrams(model.counts.quarantineGrams)}
            href="/inventory"
          />
        </dl>
      ) : null}

      <section className="flex min-w-0 flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-base font-medium text-foreground">今日待办</h2>
          <Link href="/production/roasts" className="text-sm text-primary hover:underline">
            烘焙批次
          </Link>
        </div>
        <ItemList
          items={model.todos}
          emptyTitle="今天没有待办"
          emptyDetail="可以从上面新建烘焙、采购入库、杯测或销售订单。草稿不会扣库存。"
        />
      </section>

      <section className="grid min-w-0 gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2">
          <h2 className="text-base font-medium text-foreground">进行中</h2>
          <ItemList
            items={model.inProgress}
            emptyTitle="没有正在烘焙的批次"
            emptyDetail="开始烘焙后会出现在这里，并进入该批次工作台。"
          />
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <h2 className="text-base font-medium text-foreground">异常</h2>
          <ItemList
            items={model.exceptions}
            emptyTitle="没有待补全批次或隔离库存"
            emptyDetail="待补全会回到对应烘焙批次；隔离库存会打开该生豆。"
          />
        </div>
      </section>

      <section className="flex min-w-0 flex-col gap-2">
        <h2 className="text-base font-medium text-foreground">最近操作</h2>
        <ItemList
          items={model.recent}
          emptyTitle="还没有库存流水或批次更新"
          emptyDetail="入库、领料、退料过账后会出现在库存流水。此处不编造操作记录。"
        />
      </section>
    </div>
  );
}

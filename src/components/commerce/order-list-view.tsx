import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import { ORDER_STATUS_LABEL, orderStatusTone } from "@/lib/order-labels";
import type { OrderStatus } from "@/domain/order";
import { cn } from "@/lib/utils";

export type OrderListRow = {
  id: string;
  code: string;
  customerName: string;
  status: OrderStatus | string;
  isDemo?: boolean;
};

export function OrderListView({
  rows,
  linkToDetail = true,
}: {
  rows: OrderListRow[];
  linkToDetail?: boolean;
}) {
  const anyDemo = rows.some((o) => o.isDemo);

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
      <Toolbar
        title="订单"
        description="草稿 → 已确认 → 部分发货 → 已完成 · 确认不等于出库"
      >
        {anyDemo ? <DemoBadge /> : null}
        <Link
          href="/commerce/orders/new"
          className={cn(
            buttonVariants({ size: "lg" }),
            "min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover",
          )}
        >
          新建订单
        </Link>
      </Toolbar>

      {rows.length === 0 ? (
        <EmptyState
          title="尚无订单"
          description="创建草稿并确认后，再进行预留与出库。"
          action={
            <Link
              href="/commerce/orders/new"
              className={cn(
                buttonVariants({ size: "lg" }),
                "mt-2 min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover",
              )}
            >
              新建订单
            </Link>
          }
        />
      ) : (
        <>
          <div className="hidden overflow-x-auto border border-border lg:block">
            <table className="w-full min-w-[32rem] border-collapse text-sm">
              <thead className="border-b border-border text-left text-xs text-text-tertiary">
                <tr>
                  <th className="px-3 py-2.5 font-medium">订单</th>
                  <th className="px-3 py-2.5 font-medium">客户</th>
                  <th className="px-3 py-2.5 font-medium">状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((o) => {
                  const status = o.status as OrderStatus;
                  const code = (
                    <span className="font-mono-id font-medium tabular-nums">
                      {o.code}
                    </span>
                  );
                  return (
                    <tr key={o.id} className="hover:bg-bg-subtle/50">
                      <td className="px-3 py-1.5">
                        {linkToDetail ? (
                          <Link
                            href={`/commerce/orders/${o.id}`}
                            className="inline-flex min-h-11 items-center gap-2 hover:underline"
                          >
                            {code}
                            {o.isDemo ? <DemoBadge /> : null}
                          </Link>
                        ) : (
                          <div className="inline-flex min-h-11 items-center gap-2">
                            {code}
                            {o.isDemo ? <DemoBadge /> : null}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-text-secondary">
                        {o.customerName}
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge
                          label={ORDER_STATUS_LABEL[status] ?? String(o.status)}
                          tone={orderStatusTone(status)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-border border border-border lg:hidden">
            {rows.map((o) => {
              const status = o.status as OrderStatus;
              const body = (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-id font-medium tabular-nums">
                      {o.code}
                    </span>
                    <StatusBadge
                      label={ORDER_STATUS_LABEL[status] ?? String(o.status)}
                      tone={orderStatusTone(status)}
                    />
                    {o.isDemo ? <DemoBadge /> : null}
                  </div>
                  <p className="text-sm text-text-tertiary">{o.customerName}</p>
                </>
              );
              return (
                <li key={o.id}>
                  {linkToDetail ? (
                    <Link
                      href={`/commerce/orders/${o.id}`}
                      className="flex min-h-14 flex-col justify-center gap-1.5 px-3 py-3 hover:bg-bg-subtle"
                    >
                      {body}
                    </Link>
                  ) : (
                    <div className="flex min-h-14 flex-col justify-center gap-1.5 px-3 py-3">
                      {body}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

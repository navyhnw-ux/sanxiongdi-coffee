import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import { ORDER_STATUS_LABEL, orderStatusTone } from "@/lib/order-labels";
import type { OrderStatus } from "@/domain/order";
import {
  ensureDemoCommerceCatalog,
  listOrders,
} from "@/services/commerce-service";
import { cn } from "@/lib/utils";

export const runtime = "nodejs";

export default async function OrdersPage() {
  return withStudioDb(async (db, ownerId) => {
    ensureDemoCommerceCatalog(db, ownerId);
    const rows = listOrders(db, ownerId);
    const anyDemo = rows.some((o) => o.isDemo);

    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
        <Toolbar
          title="订单"
          description="草稿 → 已确认 → 部分发货 → 已完成。确认不等于出库。"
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
          <EmptyState title="尚无订单" description="创建草稿后确认，再预留与出库。" />
        ) : (
          <ul className="divide-y divide-border border border-border">
            {rows.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/commerce/orders/${o.id}`}
                  className="flex flex-col gap-2 px-3 py-4 transition hover:bg-bg-subtle sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium tabular-nums text-foreground">
                      {o.code}
                    </span>
                    <StatusBadge
                      label={ORDER_STATUS_LABEL[o.status as OrderStatus]}
                      tone={orderStatusTone(o.status as OrderStatus)}
                    />
                    {o.isDemo ? <DemoBadge /> : null}
                  </div>
                  <p className="text-sm text-text-tertiary">{o.customerName}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  });
}

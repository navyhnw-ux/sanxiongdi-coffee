import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { DEMO_LABEL } from "@/data/demo";
import {
  ORDER_STATUS_LABEL,
  orderStatusTone,
} from "@/lib/order-labels";
import type { OrderStatus } from "@/domain/order";
import {
  ensureDemoCommerceCatalog,
  listOrders,
} from "@/services/commerce-service";

export const runtime = "nodejs";

export default async function OrdersPage() {
  return withStudioDb(async (db, ownerId) => {
    
    ensureDemoCommerceCatalog(db, ownerId);
    const rows = listOrders(db, ownerId);

    return (
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-3xl tracking-tight text-brand-ink">
              订单
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              草稿 → 已确认 → 部分发货 → 已完成。确认不等于出库。
            </p>
          </div>
          <Link
            href="/commerce/orders/new"
            className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm text-primary-foreground"
          >
            新建订单
          </Link>
        </header>

        {rows.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
            尚无订单。
          </p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {rows.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/commerce/orders/${o.id}`}
                  className="flex flex-col gap-2 py-4 transition hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{o.code}</span>
                    <StatusBadge
                      label={ORDER_STATUS_LABEL[o.status as OrderStatus]}
                      tone={orderStatusTone(o.status as OrderStatus)}
                    />
                    {o.isDemo ? (
                      <Badge
                        variant="outline"
                        className="border-warning/40 bg-warning/15 text-warning-foreground"
                      >
                        {DEMO_LABEL}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {o.customerName}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    );

  });
}

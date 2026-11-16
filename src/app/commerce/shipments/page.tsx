import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import {
  SHIPMENT_STATUS_LABEL,
  shipmentStatusTone,
} from "@/lib/order-labels";
import type { ShipmentStatus } from "@/domain/order";
import { listShipments } from "@/services/commerce-service";
import { cn } from "@/lib/utils";

export const runtime = "nodejs";

export default async function ShipmentsPage() {
  return withStudioDb(async (db, ownerId) => {
    const rows = listShipments(db, ownerId);
    const anyDemo = rows.some((s) => s.isDemo);

    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
        <Toolbar
          title="发货"
          description="已过账出库不可删除；错误用反向流水修正。支持部分出库。"
        >
          {anyDemo ? <DemoBadge /> : null}
          <Link
            href="/commerce/orders"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "min-h-11",
            )}
          >
            去订单
          </Link>
        </Toolbar>

        {rows.length === 0 ? (
          <EmptyState
            title="尚无出库"
            description="请在订单详情预留库存后再过账出库。"
          />
        ) : (
          <ul className="divide-y divide-border border border-border">
            {rows.map((s) => (
              <li
                key={s.id}
                className="flex flex-col gap-1 px-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium tabular-nums text-foreground">
                    {s.code}
                  </span>
                  <StatusBadge
                    label={SHIPMENT_STATUS_LABEL[s.status as ShipmentStatus]}
                    tone={shipmentStatusTone(s.status as ShipmentStatus)}
                  />
                  {s.isDemo ? <DemoBadge /> : null}
                </div>
                <p className="text-sm text-text-tertiary">订单 {s.orderCode}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  });
}

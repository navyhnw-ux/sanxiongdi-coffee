import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { DEMO_LABEL } from "@/data/demo";
import {
  SHIPMENT_STATUS_LABEL,
  shipmentStatusTone,
} from "@/lib/order-labels";
import type { ShipmentStatus } from "@/domain/order";
import { listShipments } from "@/services/commerce-service";

export const runtime = "nodejs";

export default async function ShipmentsPage() {
  return withStudioDb(async (db, ownerId) => {
    const rows = listShipments(db, ownerId);

    return (
      <div className="flex flex-col gap-6">
        <div className="text-sm">
          <Link
            href="/commerce"
            className="text-muted-foreground hover:text-foreground"
          >
            ← 经营
          </Link>
        </div>
        <header>
          <h1 className="font-display text-3xl tracking-tight text-brand-ink">
            出库单
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            已过账出库不可删除；错误用反向流水修正。支持部分出库。
          </p>
        </header>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            尚无出库。请在订单详情预留后过账。
          </p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {rows.map((s) => (
              <li
                key={s.id}
                className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{s.code}</span>
                  <StatusBadge
                    label={SHIPMENT_STATUS_LABEL[s.status as ShipmentStatus]}
                    tone={shipmentStatusTone(s.status as ShipmentStatus)}
                  />
                  {s.isDemo ? (
                    <Badge
                      variant="outline"
                      className="border-warning/40 bg-warning/15 text-warning-foreground"
                    >
                      {DEMO_LABEL}
                    </Badge>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground">
                  订单 {s.orderCode}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    );

  });
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { withStudioDb } from "@/db/runtime";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { MetricValue } from "@/components/ui/metric";
import { OrderActions } from "@/components/commerce/order-actions";
import { DEMO_LABEL } from "@/data/demo";
import {
  ORDER_STATUS_LABEL,
  orderStatusTone,
} from "@/lib/order-labels";
import type { OrderStatus } from "@/domain/order";
import { getOrderDetail } from "@/services/commerce-service";

export const runtime = "nodejs";

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return withStudioDb(async (db, ownerId) => {
    const { id } = await params;
    
    const detail = getOrderDetail(db, id, ownerId);
    if (!detail) notFound();

    const lots = (
      db
        .prepare(
          `SELECT id, lot_code, on_hand_bags, reserved_bags, quality_status, sku_id
           FROM finished_lots
           WHERE owner_id = ? AND quality_status = 'released' AND on_hand_bags > reserved_bags
           ORDER BY created_at DESC`,
        )
        .all(ownerId) as Array<{
        id: string;
        lot_code: string;
        on_hand_bags: number;
        reserved_bags: number;
        sku_id: string;
      }>
    )
      .filter((l) => detail.items.some((i) => i.skuId === l.sku_id))
      .map((l) => ({
        id: l.id,
        lotCode: l.lot_code,
        availableBags: l.on_hand_bags - l.reserved_bags,
      }));

    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap gap-3 text-sm">
          <Link
            href="/commerce/orders"
            className="text-muted-foreground hover:text-foreground"
          >
            ← 订单列表
          </Link>
          <Link
            href={`/commerce/trace?orderId=${detail.order.id}`}
            className="text-muted-foreground hover:text-foreground"
          >
            全链路追溯
          </Link>
        </div>

        <header className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-3xl tracking-tight text-brand-ink">
              {detail.order.code}
            </h1>
            <StatusBadge
              label={ORDER_STATUS_LABEL[detail.order.status as OrderStatus]}
              tone={orderStatusTone(detail.order.status as OrderStatus)}
            />
            {detail.order.isDemo ? (
              <Badge
                variant="outline"
                className="border-warning/40 bg-warning/15 text-warning-foreground"
              >
                {DEMO_LABEL}
              </Badge>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            客户 {detail.customer.name}
            {detail.customer.isDemo ? ` · ${DEMO_LABEL}` : ""}
          </p>
        </header>

        <section className="flex flex-col gap-2">
          <h2 className="font-display text-xl text-brand-ink">商品行</h2>
          <ul className="divide-y divide-border border-y border-border text-sm">
            {detail.items.map((i) => (
              <li
                key={i.id}
                className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between"
              >
                <span className="font-medium">
                  {i.skuName}
                  <span className="text-muted-foreground"> · {i.skuCode}</span>
                </span>
                <span className="text-muted-foreground">
                  订{" "}
                  <MetricValue className="inline text-sm">
                    {i.quantityBags}
                  </MetricValue>{" "}
                  · 已出{" "}
                  <MetricValue className="inline text-sm">
                    {i.shippedBags}
                  </MetricValue>{" "}
                  · 预留{" "}
                  <MetricValue className="inline text-sm">
                    {i.reservedBags}
                  </MetricValue>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <OrderActions
          orderId={detail.order.id}
          status={detail.order.status}
          items={detail.items}
          lots={lots}
        />
      </div>
    );

  });
}

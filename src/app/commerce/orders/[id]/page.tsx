import Link from "next/link";
import { notFound } from "next/navigation";
import { withStudioDb } from "@/db/runtime";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { MetricValue } from "@/components/ui/metric";
import { Toolbar } from "@/components/ui/toolbar";
import { OrderActions } from "@/components/commerce/order-actions";
import {
  ORDER_STATUS_LABEL,
  orderStatusTone,
} from "@/lib/order-labels";
import type { OrderStatus } from "@/domain/order";
import { getOrderDetail } from "@/services/commerce-service";
import { cn } from "@/lib/utils";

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
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar
          title={detail.order.code}
          description={`客户 ${detail.customer.name}`}
        >
          <StatusBadge
            label={ORDER_STATUS_LABEL[detail.order.status as OrderStatus]}
            tone={orderStatusTone(detail.order.status as OrderStatus)}
          />
          {detail.order.isDemo || detail.customer.isDemo ? (
            <DemoBadge />
          ) : null}
          <Link
            href="/commerce/orders"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "min-h-11",
            )}
          >
            订单列表
          </Link>
          <Link
            href={`/commerce/trace?orderId=${detail.order.id}`}
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "min-h-11",
            )}
          >
            全链路追溯
          </Link>
        </Toolbar>

        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-foreground">商品行</h2>
          <ul className="divide-y divide-border border border-border text-sm">
            {detail.items.map((i) => (
              <li
                key={i.id}
                className="flex flex-col gap-1 px-3 py-3 sm:flex-row sm:justify-between"
              >
                <span className="font-medium">
                  {i.skuName}
                  <span className="tabular-nums text-text-tertiary">
                    {" "}
                    · {i.skuCode}
                  </span>
                </span>
                <span className="text-text-secondary">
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

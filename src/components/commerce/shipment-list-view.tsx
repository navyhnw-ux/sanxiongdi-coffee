import Link from "next/link";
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
import { cn } from "@/lib/utils";

export type ShipmentListRow = {
  id: string;
  code: string;
  orderCode: string;
  status: ShipmentStatus | string;
  isDemo?: boolean;
};

export function ShipmentListView({
  rows,
  linkToOrders = true,
}: {
  rows: ShipmentListRow[];
  linkToOrders?: boolean;
}) {
  const anyDemo = rows.some((s) => s.isDemo);

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
      <Toolbar
        title="发货"
        description="已过账出库不可删除；错误用反向流水修正 · 支持部分出库"
      >
        {anyDemo ? <DemoBadge /> : null}
        {linkToOrders ? (
          <Link
            href="/commerce/orders"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "min-h-11",
            )}
          >
            去订单
          </Link>
        ) : null}
      </Toolbar>

      {rows.length === 0 ? (
        <EmptyState
          title="尚无出库"
          description="请在订单详情预留库存后再过账出库。"
          action={
            linkToOrders ? (
              <Link
                href="/commerce/orders"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "mt-2 min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover",
                )}
              >
                去订单
              </Link>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="hidden overflow-x-auto border border-border lg:block">
            <table className="w-full min-w-[28rem] border-collapse text-sm">
              <thead className="border-b border-border text-left text-xs text-text-tertiary">
                <tr>
                  <th className="px-3 py-2.5 font-medium">出库单</th>
                  <th className="px-3 py-2.5 font-medium">订单</th>
                  <th className="px-3 py-2.5 font-medium">状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((s) => {
                  const status = s.status as ShipmentStatus;
                  return (
                    <tr key={s.id} className="hover:bg-bg-subtle/50">
                      <td className="px-3 py-2.5">
                        <span className="inline-flex min-h-11 items-center gap-2 font-mono-id font-medium tabular-nums">
                          {s.code}
                          {s.isDemo ? <DemoBadge /> : null}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 tabular-nums text-text-secondary">
                        {s.orderCode}
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge
                          label={
                            SHIPMENT_STATUS_LABEL[status] ?? String(s.status)
                          }
                          tone={shipmentStatusTone(status)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-border border border-border lg:hidden">
            {rows.map((s) => {
              const status = s.status as ShipmentStatus;
              return (
                <li
                  key={s.id}
                  className="flex min-h-14 flex-col justify-center gap-1.5 px-3 py-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-id font-medium tabular-nums">
                      {s.code}
                    </span>
                    <StatusBadge
                      label={SHIPMENT_STATUS_LABEL[status] ?? String(s.status)}
                      tone={shipmentStatusTone(status)}
                    />
                    {s.isDemo ? <DemoBadge /> : null}
                  </div>
                  <p className="text-sm text-text-tertiary">
                    订单 {s.orderCode}
                  </p>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

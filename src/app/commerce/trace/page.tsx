import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import {
  ensureDemoCommerceCatalog,
  listOrders,
} from "@/services/commerce-service";
import { traceOrderChain } from "@/services/trace-service";
import {
  ORDER_STATUS_LABEL,
  RETURN_STATUS_LABEL,
  SHIPMENT_STATUS_LABEL,
} from "@/lib/order-labels";
import type { OrderStatus, ReturnStatus, ShipmentStatus } from "@/domain/order";
import { QUALITY_STATUS_LABEL } from "@/components/cupping/cupping-labels";
import type { QualityStatus } from "@/domain/types";
import { ROAST_STATUS_LABEL } from "@/lib/roast-labels";
import type { RoastBatchStatus } from "@/domain/roast-batch";
import { cn } from "@/lib/utils";

function formatMeta(
  kind: string,
  meta: Record<string, string | number | null>,
): string {
  return Object.entries(meta)
    .map(([k, v]) => {
      if (v == null) return `${k}: —`;
      if (k === "status") {
        if (kind === "order") {
          return `状态: ${ORDER_STATUS_LABEL[String(v) as OrderStatus] ?? v}`;
        }
        if (kind === "shipment") {
          return `状态: ${SHIPMENT_STATUS_LABEL[String(v) as ShipmentStatus] ?? v}`;
        }
        if (kind === "sales_return") {
          return `状态: ${RETURN_STATUS_LABEL[String(v) as ReturnStatus] ?? v}`;
        }
        if (kind === "roast_batch") {
          return `状态: ${ROAST_STATUS_LABEL[String(v) as RoastBatchStatus] ?? v}`;
        }
      }
      if (k === "quality") {
        return `质量: ${QUALITY_STATUS_LABEL[String(v) as QualityStatus] ?? v}`;
      }
      const keyZh: Record<string, string> = {
        code: "编码",
        bags: "袋数",
        grams: "克",
        type: "类型",
        planned: "计划",
        issued: "已领",
        onHand: "在库",
      };
      return `${keyZh[k] ?? k}: ${v}`;
    })
    .join(" · ");
}

export const runtime = "nodejs";

const KIND_LABEL: Record<string, string> = {
  order: "订单",
  customer: "客户",
  shipment: "出库",
  finished_lot: "成品 Lot",
  production_run: "生产运行",
  roasted_lot: "熟豆 Lot",
  roast_batch: "烘焙批次",
  green_lot: "生豆 Lot",
  sales_return: "退货",
};

export default async function TracePage({
  searchParams,
}: {
  searchParams: Promise<{ orderId?: string }>;
}) {
  return withStudioDb(async (db, ownerId) => {
    const { orderId } = await searchParams;
    ensureDemoCommerceCatalog(db, ownerId);
    const orders = listOrders(db, ownerId);
    const selected = orderId ?? orders[0]?.id;
    const chain = selected ? traceOrderChain(db, selected) : null;
    const anyDemo = orders.some((o) => o.isDemo);

    return (
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar
          title="熟豆 / 追溯"
          description="订单 → 出库 → 成品 → 生产 → 烘焙 → 生豆；退货一并列出。"
        >
          {anyDemo ? <DemoBadge /> : null}
        </Toolbar>

        <section className="flex flex-col gap-2" aria-label="选择订单">
          <h2 className="text-sm font-semibold text-foreground">选择订单</h2>
          {orders.length === 0 ? (
            <EmptyState title="暂无订单" description="创建订单后即可追溯。" />
          ) : (
            <ul className="divide-y divide-border border border-border">
              {orders.map((o) => (
                <li key={o.id}>
                  <Link
                    href={`/commerce/trace?orderId=${o.id}`}
                    className={cn(
                      "flex min-h-12 items-center justify-between gap-3 px-3 py-3 text-sm",
                      o.id === selected ? "bg-primary/10" : "hover:bg-bg-subtle",
                    )}
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="font-medium tabular-nums text-foreground">
                        {o.code}
                      </span>
                      {o.isDemo ? <DemoBadge /> : null}
                    </div>
                    <StatusBadge
                      label={ORDER_STATUS_LABEL[o.status as OrderStatus]}
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {chain ? (
          <ol className="divide-y divide-border border border-border">
            {chain.map((node, idx) => (
              <li
                key={`${node.kind}-${node.id}-${idx}`}
                className="px-3 py-3"
              >
                <p className="text-xs text-text-tertiary">
                  {KIND_LABEL[node.kind] ?? node.kind}
                </p>
                <p className="font-medium text-foreground">{node.label}</p>
                {node.meta ? (
                  <p className="mt-1 text-xs text-text-tertiary">
                    {formatMeta(node.kind, node.meta)}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        ) : orders.length > 0 ? (
          <EmptyState title="无法加载链路" description="请重新选择订单。" />
        ) : null}
      </div>
    );
  });
}

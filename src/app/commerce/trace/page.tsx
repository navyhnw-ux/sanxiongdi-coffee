import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { StatusBadge } from "@/components/ui/status-badge";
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
            全链路追溯
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            订单 → 出库 → 成品 → 生产 → 烘焙 → 生豆；退货一并列出。
          </p>
        </header>

        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">选择订单</h2>
          <ul className="flex flex-col gap-2">
            {orders.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/commerce/trace?orderId=${o.id}`}
                  className={`flex min-h-11 items-center justify-between rounded-lg border px-3 text-sm ${
                    o.id === selected
                      ? "border-primary bg-primary/10"
                      : "border-border"
                  }`}
                >
                  <span>{o.code}</span>
                  <StatusBadge
                    label={ORDER_STATUS_LABEL[o.status as OrderStatus]}
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {chain ? (
          <ol className="flex flex-col gap-0 border-y border-border">
            {chain.map((node, idx) => (
              <li
                key={`${node.kind}-${node.id}-${idx}`}
                className="border-b border-border/60 py-3 last:border-0"
              >
                <p className="text-xs text-muted-foreground">
                  {KIND_LABEL[node.kind] ?? node.kind}
                </p>
                <p className="font-medium">{node.label}</p>
                {node.meta ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatMeta(node.kind, node.meta)}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">暂无订单可追溯。</p>
        )}
      </div>
    );

  });
}

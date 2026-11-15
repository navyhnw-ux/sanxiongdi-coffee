import type { DbHandle } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";

export type TraceNode = {
  kind: string;
  id: string;
  label: string;
  meta?: Record<string, string | number | null>;
};

/**
 * 全链路追溯：订单 → 出库 → 成品 Lot → 生产运行 → 熟豆/烘焙 → 生豆。
 */
export function traceOrderChain(
  db: DbHandle,
  orderId: string,
  ownerId = LOCAL_OWNER_ID,
): TraceNode[] | null {
  const order = db
    .prepare(`SELECT * FROM orders WHERE id = ? AND owner_id = ?`)
    .get(orderId, ownerId) as Record<string, unknown> | undefined;
  if (!order) return null;

  const nodes: TraceNode[] = [
    {
      kind: "order",
      id: String(order.id),
      label: `订单 ${order.code}`,
      meta: { status: String(order.status) },
    },
  ];

  const customer = db
    .prepare(`SELECT * FROM customers WHERE id = ?`)
    .get(String(order.customer_id)) as Record<string, unknown> | undefined;
  if (customer) {
    nodes.push({
      kind: "customer",
      id: String(customer.id),
      label: `客户 ${customer.name}`,
      meta: { code: String(customer.code) },
    });
  }

  const shipments = db
    .prepare(`SELECT * FROM shipments WHERE order_id = ? ORDER BY created_at`)
    .all(orderId) as Record<string, unknown>[];

  for (const sh of shipments) {
    nodes.push({
      kind: "shipment",
      id: String(sh.id),
      label: `出库 ${sh.code}`,
      meta: { status: String(sh.status) },
    });
    const lines = db
      .prepare(`SELECT * FROM shipment_lines WHERE shipment_id = ?`)
      .all(String(sh.id)) as Record<string, unknown>[];
    for (const line of lines) {
      const lotId = String(line.finished_lot_id);
      const lot = db
        .prepare(`SELECT * FROM finished_lots WHERE id = ?`)
        .get(lotId) as Record<string, unknown> | undefined;
      if (!lot) continue;
      nodes.push({
        kind: "finished_lot",
        id: lotId,
        label: `成品 ${lot.lot_code}`,
        meta: {
          bags: Number(line.quantity_bags),
          quality: String(lot.quality_status),
        },
      });

      if (lot.production_run_id) {
        const run = db
          .prepare(`SELECT * FROM production_runs WHERE id = ?`)
          .get(String(lot.production_run_id)) as
          | Record<string, unknown>
          | undefined;
        if (run) {
          nodes.push({
            kind: "production_run",
            id: String(run.id),
            label: `生产 ${run.code}`,
            meta: { type: String(run.run_type) },
          });
          const inputs = db
            .prepare(
              `SELECT * FROM production_inputs WHERE production_run_id = ?`,
            )
            .all(String(run.id)) as Record<string, unknown>[];
          for (const inp of inputs) {
            if (inp.roasted_lot_id) {
              const rl = db
                .prepare(`SELECT * FROM roasted_lots WHERE id = ?`)
                .get(String(inp.roasted_lot_id)) as
                | Record<string, unknown>
                | undefined;
              if (rl) {
                nodes.push({
                  kind: "roasted_lot",
                  id: String(rl.id),
                  label: `熟豆 ${rl.lot_code}`,
                  meta: { grams: Number(inp.quantity_grams) },
                });
                const batch = db
                  .prepare(`SELECT * FROM roast_batches WHERE id = ?`)
                  .get(String(rl.roast_batch_id)) as
                  | Record<string, unknown>
                  | undefined;
                if (batch) {
                  nodes.push({
                    kind: "roast_batch",
                    id: String(batch.id),
                    label: `烘焙 ${batch.batch_code}`,
                    meta: { status: String(batch.status) },
                  });
                  const greens = db
                    .prepare(
                      `SELECT g.supplier_lot_code, i.planned_grams, i.issued_grams
                       FROM roast_batch_inputs i
                       JOIN green_bean_lots g ON g.id = i.green_bean_lot_id
                       WHERE i.roast_batch_id = ?`,
                    )
                    .all(String(batch.id)) as Record<string, unknown>[];
                  for (const g of greens) {
                    nodes.push({
                      kind: "green_lot",
                      id: String(g.supplier_lot_code),
                      label: `生豆 ${g.supplier_lot_code}`,
                      meta: {
                        planned: Number(g.planned_grams),
                        issued: Number(g.issued_grams),
                      },
                    });
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  const returns = db
    .prepare(`SELECT * FROM sales_returns WHERE order_id = ?`)
    .all(orderId) as Record<string, unknown>[];
  for (const r of returns) {
    nodes.push({
      kind: "sales_return",
      id: String(r.id),
      label: `退货 ${r.code}`,
      meta: { status: String(r.status) },
    });
  }

  return nodes;
}

export function traceFinishedLot(
  db: DbHandle,
  finishedLotId: string,
  ownerId = LOCAL_OWNER_ID,
): TraceNode[] | null {
  const lot = db
    .prepare(`SELECT * FROM finished_lots WHERE id = ? AND owner_id = ?`)
    .get(finishedLotId, ownerId) as Record<string, unknown> | undefined;
  if (!lot) return null;
  const orderRow = db
    .prepare(
      `SELECT o.id FROM orders o
       JOIN shipments s ON s.order_id = o.id
       JOIN shipment_lines l ON l.shipment_id = s.id
       WHERE l.finished_lot_id = ?
       ORDER BY s.created_at DESC LIMIT 1`,
    )
    .get(finishedLotId) as { id: string } | undefined;
  if (orderRow) return traceOrderChain(db, orderRow.id, ownerId);
  return [
    {
      kind: "finished_lot",
      id: finishedLotId,
      label: `成品 ${lot.lot_code}`,
      meta: {
        onHand: Number(lot.on_hand_bags),
        quality: String(lot.quality_status),
      },
    },
  ];
}

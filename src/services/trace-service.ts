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


/**
 * 成品批次的生产谱系（内部工作台使用）。
 * 与 traceOrderChain 分离：不读取订单、客户、收件地址或退货信息。
 */
export function traceFinishedLotLineage(
  db: DbHandle,
  finishedLotId: string,
  ownerId = LOCAL_OWNER_ID,
): TraceNode[] | null {
  const lot = db
    .prepare(
      `SELECT f.*, s.name AS sku_name, s.code AS sku_code,
              s.net_weight_grams, p.name AS product_name
       FROM finished_lots f
       JOIN skus s ON s.id = f.sku_id AND s.owner_id = f.owner_id
       JOIN products p ON p.id = s.product_id AND p.owner_id = f.owner_id
       WHERE f.id = ? AND f.owner_id = ?`,
    )
    .get(finishedLotId, ownerId) as Record<string, unknown> | undefined;
  if (!lot) return null;

  const nodes: TraceNode[] = [{
    kind: "finished_lot",
    id: String(lot.id),
    label: `成品批次 ${lot.lot_code}`,
    meta: {
      product: String(lot.product_name),
      sku: String(lot.sku_name),
      skuCode: String(lot.sku_code),
      netWeightGrams: Number(lot.net_weight_grams),
      quality: String(lot.quality_status),
      bags: Number(lot.on_hand_bags),
      pendingBags: Number(lot.pending_bags ?? 0),
    },
  }];

  const runId = lot.production_run_id == null ? null : String(lot.production_run_id);
  if (!runId) return nodes;
  const run = db
    .prepare(`SELECT * FROM production_runs WHERE id = ? AND owner_id = ?`)
    .get(runId, ownerId) as Record<string, unknown> | undefined;
  if (!run) return nodes;

  nodes.push({
    kind: "production_run",
    id: String(run.id),
    label: `包装生产 ${run.code}`,
    meta: {
      status: String(run.status),
      completedAt: run.completed_at == null ? null : String(run.completed_at),
      goodBags: run.actual_good_bags == null ? null : Number(run.actual_good_bags),
    },
  });

  const inputs = db
    .prepare(
      `SELECT * FROM production_inputs
       WHERE production_run_id = ? ORDER BY line_no ASC`,
    )
    .all(runId) as Record<string, unknown>[];

  const seenRoasted = new Set<string>();
  const seenGreen = new Set<string>();
  const seenBatches = new Set<string>();

  const addGreenLot = (greenLotId: string, context: string) => {
    if (seenGreen.has(greenLotId)) return;
    seenGreen.add(greenLotId);
    const green = db
      .prepare(
        `SELECT g.*, p.origin_country, p.region, p.process_method, p.variety
         FROM green_bean_lots g
         JOIN green_bean_profiles p ON p.id = g.profile_id AND p.owner_id = g.owner_id
         WHERE g.id = ? AND g.owner_id = ?`,
      )
      .get(greenLotId, ownerId) as Record<string, unknown> | undefined;
    if (!green) return;
    nodes.push({
      kind: "green_lot",
      id: String(green.id),
      label: `生豆 ${green.supplier_lot_code}`,
      meta: {
        origin: [green.origin_country, green.region].filter(Boolean).join(" · "),
        process: green.process_method == null ? null : String(green.process_method),
        variety: green.variety == null ? null : String(green.variety),
        receivedDate: green.received_date == null ? null : String(green.received_date),
        context,
      },
    });
  };

  for (const input of inputs) {
    if (input.green_bean_lot_id) {
      addGreenLot(String(input.green_bean_lot_id), "生产直接投入");
    }
    if (!input.roasted_lot_id) continue;
    const roastedId = String(input.roasted_lot_id);
    if (seenRoasted.has(roastedId)) continue;
    seenRoasted.add(roastedId);

    const roasted = db
      .prepare(`SELECT * FROM roasted_lots WHERE id = ? AND owner_id = ?`)
      .get(roastedId, ownerId) as Record<string, unknown> | undefined;
    if (!roasted) continue;
    nodes.push({
      kind: "roasted_lot",
      id: String(roasted.id),
      label: `熟豆批次 ${roasted.lot_code}`,
      meta: { quality: String(roasted.quality_status) },
    });

    const cuppings = db
      .prepare(
        `SELECT id, status, total_score, quality_decision, submitted_at
         FROM cupping_sessions
         WHERE roasted_lot_id = ? AND owner_id = ? AND status = 'submitted'
         ORDER BY submitted_at DESC`,
      )
      .all(roastedId, ownerId) as Record<string, unknown>[];
    for (const cup of cuppings) {
      nodes.push({
        kind: "cupping",
        id: String(cup.id),
        label: "已提交杯测",
        meta: {
          score: cup.total_score == null ? null : Number(cup.total_score),
          decision: cup.quality_decision == null ? null : String(cup.quality_decision),
          submittedAt: cup.submitted_at == null ? null : String(cup.submitted_at),
        },
      });
    }

    const roastId = String(roasted.roast_batch_id);
    if (!seenBatches.has(roastId)) {
      seenBatches.add(roastId);
      const roast = db
        .prepare(`SELECT * FROM roast_batches WHERE id = ? AND owner_id = ?`)
        .get(roastId, ownerId) as Record<string, unknown> | undefined;
      if (roast) {
        nodes.push({
          kind: "roast_batch",
          id: String(roast.id),
          label: `烘焙批次 ${roast.batch_code}`,
          meta: {
            status: String(roast.status),
            actualInputGrams: roast.actual_input_grams == null ? null : Number(roast.actual_input_grams),
            dropOutputGrams: roast.drop_output_grams == null ? null : Number(roast.drop_output_grams),
          },
        });
        const greenInputs = db
          .prepare(
            `SELECT green_bean_lot_id
             FROM roast_batch_inputs
             WHERE roast_batch_id = ? AND issued_grams > COALESCE(returned_grams, 0)
             ORDER BY line_no`,
          )
          .all(roastId) as Record<string, unknown>[];
        for (const greenInput of greenInputs) {
          addGreenLot(String(greenInput.green_bean_lot_id), "烘焙实际领料");
        }
      }
    }
  }
  return nodes;
}

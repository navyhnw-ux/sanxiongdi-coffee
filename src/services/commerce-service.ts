import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import {
  assertOrderAllowsReservation,
  assertOrderAllowsShipment,
  nextOrderStatusAfterShipment,
  validateFinishedGoodsReservation,
  validatePartialShipment,
  type OrderStatus,
  type ReturnStatus,
  type ShipmentStatus,
} from "@/domain/order";
import {
  applyFinishedQualityReleaseAll,
  applyFinishedReturnPending,
  applyFinishedReturnQc,
  deriveFinishedLotQualityStatus,
  type FinishedLotLayers,
} from "@/domain/finished-lot-quality";
import { err, ok, type Result } from "@/domain/result";
import { withTransaction, type DbHandle } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";
import { ensureDemoRecipeCatalog } from "./recipe-service";

function layersFromFinishedLotRow(row: Record<string, unknown>): FinishedLotLayers {
  return {
    onHandBags: Number(row.on_hand_bags),
    pendingBags: Number(row.pending_bags ?? 0),
    releasedBags: Number(row.released_bags ?? 0),
    rejectedBags: Number(row.rejected_bags ?? 0),
    quarantinedBags: Number(row.quarantined_bags ?? 0),
    reservedBags: Number(row.reserved_bags ?? 0),
  };
}

function persistFinishedLotLayers(
  db: DatabaseSync,
  lotId: string,
  layers: FinishedLotLayers,
  now: string,
) {
  const status = deriveFinishedLotQualityStatus(layers);
  db.prepare(
    `UPDATE finished_lots
     SET on_hand_bags = ?, pending_bags = ?, released_bags = ?, rejected_bags = ?,
         quarantined_bags = ?, reserved_bags = ?, quality_status = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    layers.onHandBags,
    layers.pendingBags,
    layers.releasedBags,
    layers.rejectedBags,
    layers.quarantinedBags,
    layers.reservedBags,
    status,
    now,
    lotId,
  );
}

export type Customer = {
  id: string;
  code: string;
  name: string;
  contactNote: string | null;
  isDemo: boolean;
};

export type SalesOrder = {
  id: string;
  code: string;
  customerId: string;
  status: OrderStatus;
  deliveryDate: string | null;
  notes: string | null;
  isDemo: boolean;
  confirmedAt: string | null;
  createdAt: string;
};

export type OrderItem = {
  id: string;
  lineNo: number;
  skuId: string;
  quantityBags: number;
  shippedBags: number;
  unitPriceMinor: number;
};

function writeAudit(
  db: DatabaseSync,
  action: string,
  entityType: string,
  entityId: string,
  details: unknown,
) {
  db.prepare(
    `INSERT INTO audit_logs (id, owner_id, action, entity_type, entity_id, details_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    crypto.randomUUID(),
    LOCAL_OWNER_ID,
    action,
    entityType,
    entityId,
    JSON.stringify(details),
    new Date().toISOString(),
  );
}

function writeFinishedMovement(
  db: DatabaseSync,
  input: {
    ownerId: string;
    finishedLotId: string;
    movementType: string;
    direction: "in" | "out";
    quantityBags: number;
    qualityStatus: string;
    onHand: number;
    reserved: number;
    referenceType: string;
    referenceId: string;
    notes?: string;
  },
) {
  db.prepare(
    `INSERT INTO finished_lot_movements
     (id, owner_id, finished_lot_id, movement_type, direction, quantity_bags, quality_status,
      balance_after_on_hand, balance_after_reserved, reference_type, reference_id, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    crypto.randomUUID(),
    input.ownerId,
    input.finishedLotId,
    input.movementType,
    input.direction,
    input.quantityBags,
    input.qualityStatus,
    input.onHand,
    input.reserved,
    input.referenceType,
    input.referenceId,
    input.notes ?? null,
    new Date().toISOString(),
  );
}

function mapCustomer(row: Record<string, unknown>): Customer {
  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    contactNote: (row.contact_note as string | null) ?? null,
    isDemo: Boolean(row.is_demo),
  };
}

function mapOrder(row: Record<string, unknown>): SalesOrder {
  return {
    id: String(row.id),
    code: String(row.code),
    customerId: String(row.customer_id),
    status: row.status as OrderStatus,
    deliveryDate: (row.delivery_date as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    isDemo: Boolean(row.is_demo),
    confirmedAt: (row.confirmed_at as string | null) ?? null,
    createdAt: String(row.created_at),
  };
}

export function listCustomers(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): Customer[] {
  return (
    db
      .prepare(
        `SELECT * FROM customers WHERE owner_id = ? ORDER BY created_at DESC`,
      )
      .all(ownerId) as Record<string, unknown>[]
  ).map(mapCustomer);
}

export function createCustomer(
  db: DbHandle,
  input: {
    code: string;
    name: string;
    contactNote?: string | null;
    isDemo?: boolean;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<Customer> {
  if (!input.code.trim() || !input.name.trim()) {
    return err("INVALID_INPUT", "客户编码与名称必填");
  }
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  try {
    db.prepare(
      `INSERT INTO customers (id, owner_id, code, name, contact_note, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      ownerId,
      input.code.trim(),
      input.name.trim(),
      input.contactNote ?? null,
      input.isDemo ? 1 : 0,
      now,
      now,
    );
  } catch {
    return err("CONFLICT", "客户编码已存在");
  }
  writeAudit(db, "customer.create", "customer", id, { code: input.code });
  return ok(mapCustomer(
    db.prepare(`SELECT * FROM customers WHERE id = ?`).get(id) as Record<
      string,
      unknown
    >,
  ));
}

export function listOrders(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): Array<SalesOrder & { customerName: string }> {
  const rows = db
    .prepare(
      `SELECT o.*, c.name AS customer_name
       FROM orders o JOIN customers c ON c.id = o.customer_id
       WHERE o.owner_id = ?
       ORDER BY o.created_at DESC`,
    )
    .all(ownerId) as Record<string, unknown>[];
  return rows.map((r) => ({
    ...mapOrder(r),
    customerName: String(r.customer_name),
  }));
}

export function getOrderDetail(
  db: DbHandle,
  orderId: string,
  ownerId = LOCAL_OWNER_ID,
): {
  order: SalesOrder;
  customer: Customer;
  items: Array<
    OrderItem & { skuCode: string; skuName: string; reservedBags: number }
  >;
} | null {
  const row = db
    .prepare(`SELECT * FROM orders WHERE id = ? AND owner_id = ?`)
    .get(orderId, ownerId) as Record<string, unknown> | undefined;
  if (!row) return null;
  const customer = mapCustomer(
    db
      .prepare(`SELECT * FROM customers WHERE id = ?`)
      .get(String(row.customer_id)) as Record<string, unknown>,
  );
  const items = db
    .prepare(
      `SELECT i.*, s.code AS sku_code, s.name AS sku_name,
              COALESCE((
                SELECT SUM(r.quantity_bags - r.fulfilled_bags)
                FROM finished_lot_reservations r
                WHERE r.order_item_id = i.id AND r.status = 'active'
              ), 0) AS reserved_bags
       FROM order_items i
       JOIN skus s ON s.id = i.sku_id
       WHERE i.order_id = ?
       ORDER BY i.line_no`,
    )
    .all(orderId) as Record<string, unknown>[];
  return {
    order: mapOrder(row),
    customer,
    items: items.map((i) => ({
      id: String(i.id),
      lineNo: Number(i.line_no),
      skuId: String(i.sku_id),
      quantityBags: Number(i.quantity_bags),
      shippedBags: Number(i.shipped_bags),
      unitPriceMinor: Number(i.unit_price_minor),
      skuCode: String(i.sku_code),
      skuName: String(i.sku_name),
      reservedBags: Number(i.reserved_bags),
    })),
  };
}

export function createOrderDraft(
  db: DbHandle,
  input: {
    customerId: string;
    code?: string;
    deliveryDate?: string | null;
    notes?: string | null;
    items: Array<{
      skuId: string;
      quantityBags: number;
      unitPriceMinor?: number;
    }>;
    isDemo?: boolean;
    idempotencyKey?: string;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<{ order: SalesOrder }> {
  return withTransaction(db, () => {
    const key = input.idempotencyKey;
    const hash = key ? createHash("sha256").update(JSON.stringify({
      customerId: input.customerId,
      code: input.code?.trim() || null,
      deliveryDate: input.deliveryDate ?? null,
      notes: input.notes ?? null,
      isDemo: Boolean(input.isDemo),
      items: input.items.map(({ skuId, quantityBags, unitPriceMinor }) =>
        ({ skuId, quantityBags, unitPriceMinor: unitPriceMinor ?? 0 })),
    })).digest("hex") : null;
    if (key) {
      const receipt = db.prepare(
        "SELECT request_hash, response_json FROM order_create_receipts WHERE owner_id = ? AND request_key = ?",
      ).get(ownerId, key) as { request_hash: string; response_json: string } | undefined;
      if (receipt) {
        if (receipt.request_hash !== hash) return err("CONFLICT", "此建单请求编号已用于其他订单内容");
        return ok(JSON.parse(receipt.response_json) as { order: SalesOrder });
      }
    }
    if (input.items.length === 0) {
      return err("INVALID_INPUT", "订单至少一行商品");
    }
    const customer = db
      .prepare(`SELECT id FROM customers WHERE id = ? AND owner_id = ?`)
      .get(input.customerId, ownerId);
    if (!customer) return err("NOT_FOUND", "找不到客户");

    for (const line of input.items) {
      if (!Number.isInteger(line.quantityBags) || line.quantityBags <= 0) {
        return err("INVALID_INPUT", "订购袋数须为正整数");
      }
      const sku = db
        .prepare(`SELECT id FROM skus WHERE id = ? AND owner_id = ?`)
        .get(line.skuId, ownerId);
      if (!sku) return err("NOT_FOUND", `找不到 SKU ${line.skuId}`);
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const code =
      input.code?.trim() || `SO-${Date.now().toString(36).toUpperCase()}`;
    db.prepare(
      `INSERT INTO orders
       (id, owner_id, code, customer_id, status, delivery_date, notes, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?)`,
    ).run(
      id,
      ownerId,
      code,
      input.customerId,
      input.deliveryDate ?? null,
      input.notes ?? null,
      input.isDemo ? 1 : 0,
      now,
      now,
    );
    input.items.forEach((line, idx) => {
      db.prepare(
        `INSERT INTO order_items
         (id, order_id, line_no, sku_id, quantity_bags, shipped_bags, unit_price_minor, currency_code)
         VALUES (?, ?, ?, ?, ?, 0, ?, 'CNY')`,
      ).run(
        crypto.randomUUID(),
        id,
        idx + 1,
        line.skuId,
        line.quantityBags,
        line.unitPriceMinor ?? 0,
      );
    });
    writeAudit(db, "order.create", "order", id, { code });
    const response = { order: mapOrder(
      db.prepare(`SELECT * FROM orders WHERE id = ?`).get(id) as Record<
        string,
        unknown
      >,
    ) };
    if (key && hash) {
      db.prepare(
        "INSERT INTO order_create_receipts (owner_id, request_key, request_hash, response_json) VALUES (?, ?, ?, ?)",
      ).run(ownerId, key, hash, JSON.stringify(response));
    }
    return ok(response);
  });
}

export function confirmOrder(
  db: DbHandle,
  orderId: string,
  ownerId = LOCAL_OWNER_ID,
): Result<SalesOrder> {
  return withTransaction(db, () => {
    const row = db
      .prepare(`SELECT * FROM orders WHERE id = ? AND owner_id = ?`)
      .get(orderId, ownerId) as Record<string, unknown> | undefined;
    if (!row) return err("NOT_FOUND", "找不到订单");
    if (row.status !== "draft") {
      return err("CONFLICT", "仅草稿订单可确认");
    }
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE orders SET status = 'confirmed', confirmed_at = ?, updated_at = ? WHERE id = ?`,
    ).run(now, now, orderId);
    writeAudit(db, "order.confirm", "order", orderId, {});
    return ok(
      mapOrder(
        db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as Record<
          string,
          unknown
        >,
      ),
    );
  });
}

export function cancelOrder(
  db: DbHandle,
  orderId: string,
  ownerId = LOCAL_OWNER_ID,
): Result<SalesOrder> {
  return withTransaction(db, () => {
    const row = db
      .prepare(`SELECT * FROM orders WHERE id = ? AND owner_id = ?`)
      .get(orderId, ownerId) as Record<string, unknown> | undefined;
    if (!row) return err("NOT_FOUND", "找不到订单");
    if (row.status === "cancelled") return err("CONFLICT", "订单已取消");
    if (row.status === "completed") {
      return err("CONFLICT", "已完成订单不可取消");
    }

    const now = new Date().toISOString();
    const reservations = db
      .prepare(
        `SELECT * FROM finished_lot_reservations
         WHERE order_id = ? AND status = 'active'`,
      )
      .all(orderId) as Record<string, unknown>[];

    for (const r of reservations) {
      const remaining = Number(r.quantity_bags) - Number(r.fulfilled_bags);
      if (remaining > 0) {
        const lot = db
          .prepare(`SELECT * FROM finished_lots WHERE id = ?`)
          .get(String(r.finished_lot_id)) as Record<string, unknown>;
        const nextReserved = Number(lot.reserved_bags) - remaining;
        db.prepare(
          `UPDATE finished_lots SET reserved_bags = ?, updated_at = ? WHERE id = ?`,
        ).run(nextReserved, now, String(lot.id));
        writeFinishedMovement(db, {
          ownerId,
          finishedLotId: String(lot.id),
          movementType: "reservation_release",
          direction: "in",
          quantityBags: remaining,
          qualityStatus: String(lot.quality_status),
          onHand: Number(lot.on_hand_bags),
          reserved: nextReserved,
          referenceType: "order",
          referenceId: orderId,
          notes: "取消订单释放未出库预留",
        });
      }
      db.prepare(
        `UPDATE finished_lot_reservations SET status = 'released', updated_at = ? WHERE id = ?`,
      ).run(now, String(r.id));
    }

    db.prepare(
      `UPDATE orders SET status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ?`,
    ).run(now, now, orderId);
    writeAudit(db, "order.cancel", "order", orderId, {
      releasedReservations: reservations.length,
    });
    return ok(
      mapOrder(
        db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as Record<
          string,
          unknown
        >,
      ),
    );
  });
}

export function reserveFinishedGoods(
  db: DbHandle,
  input: {
    orderId: string;
    orderItemId: string;
    finishedLotId: string;
    quantityBags: number;
    idempotencyKey: string;
    replayOnly?: boolean;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<{ reservationId: string }> {
  return withTransaction(db, () => {
    const existing = db
      .prepare(
        `SELECT id, order_id, order_item_id, finished_lot_id, quantity_bags
         FROM finished_lot_reservations WHERE owner_id = ? AND idempotency_key = ?`,
      )
      .get(ownerId, input.idempotencyKey) as {
        id: string;
        order_id: string;
        order_item_id: string;
        finished_lot_id: string;
        quantity_bags: number;
      } | undefined;
    if (existing) {
      if (existing.order_id !== input.orderId || existing.order_item_id !== input.orderItemId ||
          existing.finished_lot_id !== input.finishedLotId || existing.quantity_bags !== input.quantityBags) {
        return err("CONFLICT", "预留请求编号已用于不同订单或批次");
      }
      return ok({ reservationId: existing.id }, ["幂等：预留已处理"]);
    }

    if (input.replayOnly) {
      return err("CONFLICT", "未找到这笔请求的原始预留。请到现场订单核对。");
    }

    const order = db
      .prepare(`SELECT * FROM orders WHERE id = ? AND owner_id = ?`)
      .get(input.orderId, ownerId) as Record<string, unknown> | undefined;
    if (!order) return err("NOT_FOUND", "找不到订单");
    const allow = assertOrderAllowsReservation(order.status as OrderStatus);
    if (!allow.ok) return allow;

    const item = db
      .prepare(`SELECT * FROM order_items WHERE id = ? AND order_id = ?`)
      .get(input.orderItemId, input.orderId) as
      | Record<string, unknown>
      | undefined;
    if (!item) return err("NOT_FOUND", "找不到订单行");

    const alreadyReserved = Number(
      (
        db
          .prepare(
            `SELECT COALESCE(SUM(quantity_bags - fulfilled_bags), 0) AS q
             FROM finished_lot_reservations
             WHERE order_item_id = ? AND status = 'active'`,
          )
          .get(input.orderItemId) as { q: number }
      ).q,
    );
    const need =
      Number(item.quantity_bags) - Number(item.shipped_bags) - alreadyReserved;
    if (input.quantityBags > need) {
      return err(
        "INVALID_INPUT",
        `预留超过订单行剩余需求（还可预留 ${need} 袋）`,
      );
    }

    const lot = db
      .prepare(`SELECT * FROM finished_lots WHERE id = ? AND owner_id = ?`)
      .get(input.finishedLotId, ownerId) as Record<string, unknown> | undefined;
    if (!lot) return err("NOT_FOUND", "找不到成品 Lot");
    if (String(lot.sku_id) !== String(item.sku_id)) {
      return err("INVALID_INPUT", "成品 Lot 与订单行 SKU 不一致");
    }

    const layers = layersFromFinishedLotRow(lot);
    const check = validateFinishedGoodsReservation({
      requestedBags: input.quantityBags,
      onHandBags: layers.releasedBags,
      reservedBags: layers.reservedBags,
      qualityStatus: "released",
    });
    if (!check.ok) return check;

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const nextReserved = layers.reservedBags + input.quantityBags;
    persistFinishedLotLayers(
      db,
      input.finishedLotId,
      { ...layers, reservedBags: nextReserved },
      now,
    );
    db.prepare(
      `INSERT INTO finished_lot_reservations
       (id, owner_id, order_id, order_item_id, finished_lot_id, quantity_bags,
        fulfilled_bags, status, idempotency_key, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, 'active', ?, ?, ?)`,
    ).run(
      id,
      ownerId,
      input.orderId,
      input.orderItemId,
      input.finishedLotId,
      input.quantityBags,
      input.idempotencyKey,
      now,
      now,
    );
    writeFinishedMovement(db, {
      ownerId,
      finishedLotId: input.finishedLotId,
      movementType: "reservation",
      direction: "out",
      quantityBags: input.quantityBags,
      qualityStatus: String(lot.quality_status),
      onHand: Number(lot.on_hand_bags),
      reserved: nextReserved,
      referenceType: "order",
      referenceId: input.orderId,
    });
    writeAudit(db, "order.reserve", "finished_lot_reservation", id, {
      quantityBags: input.quantityBags,
    });
    return ok({ reservationId: id });
  });
}

export function postShipment(
  db: DbHandle,
  input: {
    orderId: string;
    lines: Array<{
      orderItemId: string;
      finishedLotId: string;
      reservationId: string;
      quantityBags: number;
    }>;
    idempotencyKey: string;
    notes?: string | null;
    isDemo?: boolean;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<{ shipmentId: string; orderStatus: OrderStatus }> {
  if (input.lines.length === 0) {
    return err("INVALID_INPUT", "出库至少一行");
  }

  return withTransaction(db, () => {
    const existing = db
      .prepare(
        `SELECT id, status FROM shipments WHERE owner_id = ? AND idempotency_key = ?`,
      )
      .get(ownerId, input.idempotencyKey) as
      | { id: string; status: string }
      | undefined;
    if (existing) {
      const orderRow = db
        .prepare(`SELECT status FROM orders WHERE id = ?`)
        .get(input.orderId) as { status: OrderStatus };
      return ok(
        {
          shipmentId: existing.id,
          orderStatus: orderRow.status,
        },
        ["幂等：出库已处理"],
      );
    }

    const order = db
      .prepare(`SELECT * FROM orders WHERE id = ? AND owner_id = ?`)
      .get(input.orderId, ownerId) as Record<string, unknown> | undefined;
    if (!order) return err("NOT_FOUND", "找不到订单");
    const allow = assertOrderAllowsShipment(order.status as OrderStatus);
    if (!allow.ok) return allow;

    for (const line of input.lines) {
      const item = db
        .prepare(`SELECT * FROM order_items WHERE id = ? AND order_id = ?`)
        .get(line.orderItemId, input.orderId) as
        | Record<string, unknown>
        | undefined;
      if (!item) return err("NOT_FOUND", "找不到订单行");
      const reservation = db
        .prepare(
          `SELECT * FROM finished_lot_reservations WHERE id = ? AND order_item_id = ? AND status = 'active'`,
        )
        .get(line.reservationId, line.orderItemId) as
        | Record<string, unknown>
        | undefined;
      if (!reservation) return err("NOT_FOUND", "找不到有效预留");
      if (String(reservation.finished_lot_id) !== line.finishedLotId) {
        return err("INVALID_INPUT", "预留与成品 Lot 不一致");
      }
      const remaining =
        Number(reservation.quantity_bags) - Number(reservation.fulfilled_bags);
      const shipCheck = validatePartialShipment({
        orderQtyBags: Number(item.quantity_bags),
        alreadyShippedBags: Number(item.shipped_bags),
        shipNowBags: line.quantityBags,
        reservedRemainingBags: remaining,
      });
      if (!shipCheck.ok) return shipCheck;

      const lot = db
        .prepare(`SELECT * FROM finished_lots WHERE id = ? AND owner_id = ?`)
        .get(line.finishedLotId, ownerId) as Record<string, unknown> | undefined;
      if (!lot) return err("NOT_FOUND", "找不到成品 Lot");
      const layers = layersFromFinishedLotRow(lot);
      if (Math.min(layers.releasedBags, layers.reservedBags) < line.quantityBags) {
        return err("INSUFFICIENT_STOCK", "已放行可用袋数不足");
      }
      if (Number(lot.on_hand_bags) < line.quantityBags) {
        return err("INSUFFICIENT_STOCK", "成品在库不足");
      }
    }

    const now = new Date().toISOString();
    const shipmentId = crypto.randomUUID();
    const code = `SH-${Date.now().toString(36).toUpperCase()}-${shipmentId.slice(0, 4).toUpperCase()}`;
    db.prepare(
      `INSERT INTO shipments
       (id, owner_id, code, order_id, status, idempotency_key, notes, is_demo, posted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'posted', ?, ?, ?, ?, ?, ?)`,
    ).run(
      shipmentId,
      ownerId,
      code,
      input.orderId,
      input.idempotencyKey,
      input.notes ?? null,
      input.isDemo ? 1 : 0,
      now,
      now,
      now,
    );

    input.lines.forEach((line, idx) => {
      const lot = db
        .prepare(`SELECT * FROM finished_lots WHERE id = ?`)
        .get(line.finishedLotId) as Record<string, unknown>;
      const layers = layersFromFinishedLotRow(lot);
      const nextLayers: FinishedLotLayers = {
        ...layers,
        onHandBags: layers.onHandBags - line.quantityBags,
        releasedBags: layers.releasedBags - line.quantityBags,
        reservedBags: layers.reservedBags - line.quantityBags,
      };
      persistFinishedLotLayers(db, line.finishedLotId, nextLayers, now);
      const nextOnHand = nextLayers.onHandBags;
      const nextReserved = nextLayers.reservedBags;

      const reservation = db
        .prepare(`SELECT * FROM finished_lot_reservations WHERE id = ?`)
        .get(line.reservationId) as Record<string, unknown>;
      const nextFulfilled =
        Number(reservation.fulfilled_bags) + line.quantityBags;
      const resStatus =
        nextFulfilled >= Number(reservation.quantity_bags)
          ? "fulfilled"
          : "active";
      db.prepare(
        `UPDATE finished_lot_reservations
         SET fulfilled_bags = ?, status = ?, updated_at = ?
         WHERE id = ?`,
      ).run(nextFulfilled, resStatus, now, line.reservationId);

      db.prepare(
        `UPDATE order_items SET shipped_bags = shipped_bags + ? WHERE id = ?`,
      ).run(line.quantityBags, line.orderItemId);

      db.prepare(
        `INSERT INTO shipment_lines
         (id, shipment_id, line_no, order_item_id, finished_lot_id, reservation_id, quantity_bags)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        crypto.randomUUID(),
        shipmentId,
        idx + 1,
        line.orderItemId,
        line.finishedLotId,
        line.reservationId,
        line.quantityBags,
      );

      writeFinishedMovement(db, {
        ownerId,
        finishedLotId: line.finishedLotId,
        movementType: "shipment",
        direction: "out",
        quantityBags: line.quantityBags,
        qualityStatus: String(lot.quality_status),
        onHand: nextOnHand,
        reserved: nextReserved,
        referenceType: "shipment",
        referenceId: shipmentId,
      });
    });

    const totals = db
      .prepare(
        `SELECT SUM(quantity_bags) AS ordered, SUM(shipped_bags) AS shipped
         FROM order_items WHERE order_id = ?`,
      )
      .get(input.orderId) as { ordered: number; shipped: number };
    const nextStatus = nextOrderStatusAfterShipment({
      orderQtyBags: Number(totals.ordered),
      shippedTotalBags: Number(totals.shipped),
    });
    db.prepare(`UPDATE orders SET status = ?, updated_at = ? WHERE id = ?`).run(
      nextStatus,
      now,
      input.orderId,
    );

    writeAudit(db, "shipment.post", "shipment", shipmentId, {
      orderId: input.orderId,
      nextStatus,
    });
    return ok({ shipmentId, orderStatus: nextStatus });
  });
}

export function receiveReturnPendingQc(
  db: DbHandle,
  input: {
    orderId?: string | null;
    shipmentId?: string | null;
    lines: Array<{ finishedLotId: string; quantityBags: number }>;
    idempotencyKey: string;
    notes?: string | null;
    isDemo?: boolean;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<{ returnId: string; status: ReturnStatus }> {
  if (input.lines.length === 0) {
    return err("INVALID_INPUT", "退货至少一行");
  }
  for (const line of input.lines) {
    if (!Number.isInteger(line.quantityBags) || line.quantityBags <= 0) {
      return err("INVALID_INPUT", "退货袋数须为正整数");
    }
  }

  return withTransaction(db, () => {
    const existing = db
      .prepare(
        `SELECT id, status FROM sales_returns WHERE owner_id = ? AND idempotency_key = ?`,
      )
      .get(ownerId, input.idempotencyKey) as
      | { id: string; status: ReturnStatus }
      | undefined;
    if (existing) {
      return ok(
        { returnId: existing.id, status: existing.status },
        ["幂等：退货已处理"],
      );
    }

    for (const line of input.lines) {
      const lot = db
        .prepare(`SELECT id FROM finished_lots WHERE id = ? AND owner_id = ?`)
        .get(line.finishedLotId, ownerId);
      if (!lot) return err("NOT_FOUND", "找不到成品 Lot");
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const code = `RT-${Date.now().toString(36).toUpperCase()}`;
    db.prepare(
      `INSERT INTO sales_returns
       (id, owner_id, code, order_id, shipment_id, status, idempotency_key, notes, is_demo,
        received_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'pending_qc', ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      ownerId,
      code,
      input.orderId ?? null,
      input.shipmentId ?? null,
      input.idempotencyKey,
      input.notes ?? null,
      input.isDemo ? 1 : 0,
      now,
      now,
      now,
    );

    for (const [idx, line] of input.lines.entries()) {
      const lot = db
        .prepare(`SELECT * FROM finished_lots WHERE id = ?`)
        .get(line.finishedLotId) as Record<string, unknown>;
      // P0-5：只增加 pending 层，不翻转已有 released
      const nextLayers = applyFinishedReturnPending(
        layersFromFinishedLotRow(lot),
        line.quantityBags,
      );
      if (!nextLayers.ok) return nextLayers;
      persistFinishedLotLayers(db, line.finishedLotId, nextLayers.value, now);
      db.prepare(
        `INSERT INTO sales_return_lines
         (id, return_id, line_no, finished_lot_id, sku_id, quantity_bags)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        crypto.randomUUID(),
        id,
        idx + 1,
        line.finishedLotId,
        String(lot.sku_id),
        line.quantityBags,
      );
      writeFinishedMovement(db, {
        ownerId,
        finishedLotId: line.finishedLotId,
        movementType: "return_pending_qc",
        direction: "in",
        quantityBags: line.quantityBags,
        qualityStatus: "pending",
        onHand: nextLayers.value.onHandBags,
        reserved: nextLayers.value.reservedBags,
        referenceType: "sales_return",
        referenceId: id,
        notes: "退货待检，不自动回到可售",
      });
    }

    writeAudit(db, "return.receive", "sales_return", id, {});
    return ok({ returnId: id, status: "pending_qc" as const });
  });
}

export function resolveReturnQc(
  db: DbHandle,
  input: {
    returnId: string;
    decision: "released" | "rejected";
  },
  ownerId = LOCAL_OWNER_ID,
): Result<{ status: ReturnStatus }> {
  return withTransaction(db, () => {
    const row = db
      .prepare(`SELECT * FROM sales_returns WHERE id = ? AND owner_id = ?`)
      .get(input.returnId, ownerId) as Record<string, unknown> | undefined;
    if (!row) return err("NOT_FOUND", "找不到退货单");
    if (row.status !== "pending_qc") {
      return err("CONFLICT", "仅待检退货可裁决");
    }
    const now = new Date().toISOString();
    const lines = db
      .prepare(`SELECT * FROM sales_return_lines WHERE return_id = ?`)
      .all(input.returnId) as Record<string, unknown>[];

    for (const line of lines) {
      const lot = db
        .prepare(`SELECT * FROM finished_lots WHERE id = ?`)
        .get(String(line.finished_lot_id)) as Record<string, unknown>;
      const qty = Number(line.quantity_bags);
      const nextLayers = applyFinishedReturnQc(
        layersFromFinishedLotRow(lot),
        qty,
        input.decision,
      );
      if (!nextLayers.ok) return nextLayers;
      persistFinishedLotLayers(db, String(lot.id), nextLayers.value, now);
      writeFinishedMovement(db, {
        ownerId,
        finishedLotId: String(lot.id),
        movementType:
          input.decision === "released" ? "return_release" : "return_reject",
        direction: "in",
        quantityBags: qty,
        qualityStatus: input.decision,
        onHand: nextLayers.value.onHandBags,
        reserved: nextLayers.value.reservedBags,
        referenceType: "sales_return",
        referenceId: input.returnId,
        notes:
          input.decision === "released"
            ? "退货质检放行（仅移动对应袋数）"
            : "退货质检不合格（仅移动对应袋数）",
      });
    }

    db.prepare(
      `UPDATE sales_returns SET status = ?, resolved_at = ?, updated_at = ? WHERE id = ?`,
    ).run(input.decision, now, now, input.returnId);
    writeAudit(db, "return.resolve", "sales_return", input.returnId, {
      decision: input.decision,
    });
    return ok({ status: input.decision });
  });
}

export function releaseFinishedLotQuality(
  db: DbHandle,
  finishedLotId: string,
  ownerId = LOCAL_OWNER_ID,
): Result<true> {
  return withTransaction(db, () => {
    const lot = db
      .prepare(`SELECT * FROM finished_lots WHERE id = ? AND owner_id = ?`)
      .get(finishedLotId, ownerId) as Record<string, unknown> | undefined;
    if (!lot) return err("NOT_FOUND", "找不到成品 Lot");
    const now = new Date().toISOString();
    const next = applyFinishedQualityReleaseAll(layersFromFinishedLotRow(lot));
    if (!next.ok) return next;
    persistFinishedLotLayers(db, finishedLotId, next.value, now);
    writeFinishedMovement(db, {
      ownerId,
      finishedLotId,
      movementType: "quality_release",
      direction: "in",
      quantityBags: next.value.releasedBags || 1,
      qualityStatus: "released",
      onHand: next.value.onHandBags,
      reserved: next.value.reservedBags,
      referenceType: "finished_lot",
      referenceId: finishedLotId,
    });
    return ok(true);
  });
}

export function listShipments(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): Array<{
  id: string;
  code: string;
  orderCode: string;
  status: ShipmentStatus;
  postedAt: string | null;
  isDemo: boolean;
}> {
  const rows = db
    .prepare(
      `SELECT s.*, o.code AS order_code
       FROM shipments s JOIN orders o ON o.id = s.order_id
       WHERE s.owner_id = ?
       ORDER BY s.created_at DESC`,
    )
    .all(ownerId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    code: String(r.code),
    orderCode: String(r.order_code),
    status: r.status as ShipmentStatus,
    postedAt: (r.posted_at as string | null) ?? null,
    isDemo: Boolean(r.is_demo),
  }));
}

export function listReturns(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): Array<{
  id: string;
  code: string;
  status: ReturnStatus;
  isDemo: boolean;
  receivedAt: string | null;
}> {
  return (
    db
      .prepare(
        `SELECT * FROM sales_returns WHERE owner_id = ? ORDER BY created_at DESC`,
      )
      .all(ownerId) as Record<string, unknown>[]
  ).map((r) => ({
    id: String(r.id),
    code: String(r.code),
    status: r.status as ReturnStatus,
    isDemo: Boolean(r.is_demo),
    receivedAt: (r.received_at as string | null) ?? null,
  }));
}

/** 演示客户 + 确保有可售成品（标注演示）。 */
export function ensureDemoCommerceCatalog(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): { customerId: string; skuId: string; finishedLotId: string | null } {
  ensureDemoRecipeCatalog(db, ownerId);
  let customer = db
    .prepare(
      `SELECT id FROM customers WHERE owner_id = ? AND code = 'CUS-DEMO'`,
    )
    .get(ownerId) as { id: string } | undefined;
  if (!customer) {
    const created = createCustomer(db, {
      code: "CUS-DEMO",
      name: "社区店客户",
      contactNote: "常购晨间拼配",
      isDemo: true,
    }, ownerId);
    if (!created.ok) throw new Error(created.error.message);
    customer = { id: created.value.id };
  }

  const sku = db
    .prepare(`SELECT id FROM skus WHERE owner_id = ? AND code = 'SKU-DEMO-227'`)
    .get(ownerId) as { id: string } | undefined;

  let finishedLotId: string | null = null;
  if (sku) {
    const lot = db
      .prepare(
        `SELECT id, quality_status, on_hand_bags FROM finished_lots
         WHERE owner_id = ? AND sku_id = ? ORDER BY created_at DESC LIMIT 1`,
      )
      .get(ownerId, sku.id) as
      | { id: string; quality_status: string; on_hand_bags: number }
      | undefined;

    if (!lot || lot.on_hand_bags <= 0) {
      // 种子一笔演示成品库存（不经包装生产，明确标注演示）
      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      db.prepare(
        `INSERT INTO finished_lots
         (id, owner_id, sku_id, lot_code, quality_status, on_hand_bags,
          pending_bags, released_bags, rejected_bags, quarantined_bags, reserved_bags,
          unit_cost_per_bag_minor, currency_code, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'released', 20, 0, 20, 0, 0, 0, 4500, 'CNY', 1, ?, ?)`,
      ).run(
        id,
        ownerId,
        sku.id,
        `FG-DEMO-${Date.now().toString(36).toUpperCase()}`,
        now,
        now,
      );
      writeFinishedMovement(db, {
        ownerId,
        finishedLotId: id,
        movementType: "demo_seed",
        direction: "in",
        quantityBags: 20,
        qualityStatus: "released",
        onHand: 20,
        reserved: 0,
        referenceType: "demo",
        referenceId: id,
        notes: "演示成品入库",
      });
      finishedLotId = id;
    } else {
      if (lot.quality_status !== "released") {
        releaseFinishedLotQuality(db, lot.id, ownerId);
      }
      finishedLotId = lot.id;
    }
  }

  return {
    customerId: customer.id,
    skuId: sku?.id ?? "",
    finishedLotId,
  };
}

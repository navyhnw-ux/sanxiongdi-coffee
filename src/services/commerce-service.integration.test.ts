import { describe, expect, it } from "vitest";
import { openMemoryDatabase } from "@/db/client";
import {
  cancelOrder,
  confirmOrder,
  createOrderDraft,
  ensureDemoCommerceCatalog,
  postShipment,
  receiveReturnPendingQc,
  reserveFinishedGoods,
  resolveReturnQc,
} from "./commerce-service";
import {
  createFinishedGoodsStocktakeDraft,
  postStocktake,
} from "./stocktake-service";
import { reverseInventoryDocument } from "./inventory-service";
import {
  createGreenBeanLot,
  createGreenBeanProfile,
  createSupplier,
  getDefaultLocation,
} from "./catalog-service";
import {
  createGoodsReceiptDraft,
  postInventoryDocument,
} from "./inventory-service";
import { traceFinishedLotLineage, traceOrderChain } from "./trace-service";
import { ensureDemoRecipeCatalog } from "./recipe-service";

describe("commerce sprint6 integration", () => {
  it("P1-3: reserve/shipment idempotent replay inside same key does not double-apply", () => {
    const db = openMemoryDatabase();
    const demo = ensureDemoCommerceCatalog(db);
    expect(demo.finishedLotId).toBeTruthy();

    const order = createOrderDraft(db, {
      customerId: demo.customerId,
      items: [{ skuId: demo.skuId, quantityBags: 4, unitPriceMinor: 6800 }],
      isDemo: true,
    });
    expect(order.ok).toBe(true);
    if (!order.ok) return;
    expect(confirmOrder(db, order.value.order.id).ok).toBe(true);
    const item = db
      .prepare(`SELECT id FROM order_items WHERE order_id = ?`)
      .get(order.value.order.id) as { id: string };

    const reservation = {
      orderId: order.value.order.id,
      orderItemId: item.id,
      finishedLotId: demo.finishedLotId!,
      quantityBags: 3,
      idempotencyKey: "res-idem-1",
    };
    expect(reserveFinishedGoods(db, { ...reservation, replayOnly: true }))
      .toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    const r1 = reserveFinishedGoods(db, reservation);
    const r2 = reserveFinishedGoods(db, { ...reservation, replayOnly: true });
    expect(reserveFinishedGoods(db, { ...reservation, quantityBags: 1, replayOnly: true }))
      .toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    expect(r1.ok && r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) return;
    expect(r2.value.reservationId).toBe(r1.value.reservationId);

    const lotAfterReserve = db
      .prepare(`SELECT reserved_bags FROM finished_lots WHERE id = ?`)
      .get(demo.finishedLotId!) as { reserved_bags: number };
    expect(lotAfterReserve.reserved_bags).toBe(3);

    const s1 = postShipment(db, {
      orderId: order.value.order.id,
      idempotencyKey: "ship-idem-1",
      lines: [
        {
          orderItemId: item.id,
          finishedLotId: demo.finishedLotId!,
          reservationId: r1.value.reservationId,
          quantityBags: 2,
        },
      ],
    });
    const s2 = postShipment(db, {
      orderId: order.value.order.id,
      idempotencyKey: "ship-idem-1",
      lines: [
        {
          orderItemId: item.id,
          finishedLotId: demo.finishedLotId!,
          reservationId: r1.value.reservationId,
          quantityBags: 2,
        },
      ],
    });
    expect(s1.ok && s2.ok).toBe(true);
    if (!s1.ok || !s2.ok) return;
    expect(s2.value.shipmentId).toBe(s1.value.shipmentId);

    const shipCount = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM shipments WHERE idempotency_key = ?`,
        )
        .get("ship-idem-1") as { c: number }
    ).c;
    expect(shipCount).toBe(1);

    const itemRow = db
      .prepare(`SELECT shipped_bags FROM order_items WHERE id = ?`)
      .get(item.id) as { shipped_bags: number };
    expect(itemRow.shipped_bags).toBe(2);
  });

  it("confirm → reserve → partial ship → complete → return pending qc", () => {
    const db = openMemoryDatabase();
    const demo = ensureDemoCommerceCatalog(db);
    expect(demo.finishedLotId).toBeTruthy();

    const order = createOrderDraft(db, {
      customerId: demo.customerId,
      items: [
        {
          skuId: demo.skuId,
          quantityBags: 5,
          unitPriceMinor: 6800,
        },
      ],
      isDemo: true,
    });
    expect(order.ok).toBe(true);
    if (!order.ok) return;

    expect(reserveFinishedGoods(db, {
      orderId: order.value.order.id,
      orderItemId: "x",
      finishedLotId: demo.finishedLotId!,
      quantityBags: 2,
      idempotencyKey: "early",
    }).ok).toBe(false);

    expect(confirmOrder(db, order.value.order.id).ok).toBe(true);
    const detail = db
      .prepare(`SELECT id FROM order_items WHERE order_id = ?`)
      .get(order.value.order.id) as { id: string };

    const reserved = reserveFinishedGoods(db, {
      orderId: order.value.order.id,
      orderItemId: detail.id,
      finishedLotId: demo.finishedLotId!,
      quantityBags: 5,
      idempotencyKey: "res-1",
    });
    expect(reserved.ok).toBe(true);
    if (!reserved.ok) return;

    const ship1 = postShipment(db, {
      orderId: order.value.order.id,
      idempotencyKey: "ship-1",
      lines: [
        {
          orderItemId: detail.id,
          finishedLotId: demo.finishedLotId!,
          reservationId: reserved.value.reservationId,
          quantityBags: 2,
        },
      ],
      isDemo: true,
    });
    expect(ship1.ok).toBe(true);
    if (!ship1.ok) return;
    expect(ship1.value.orderStatus).toBe("partially_shipped");

    const ship2 = postShipment(db, {
      orderId: order.value.order.id,
      idempotencyKey: "ship-2",
      lines: [
        {
          orderItemId: detail.id,
          finishedLotId: demo.finishedLotId!,
          reservationId: reserved.value.reservationId,
          quantityBags: 3,
        },
      ],
    });
    expect(ship2.ok).toBe(true);
    if (!ship2.ok) return;
    expect(ship2.value.orderStatus).toBe("completed");

    const ret = receiveReturnPendingQc(db, {
      orderId: order.value.order.id,
      shipmentId: ship2.value.shipmentId,
      lines: [{ finishedLotId: demo.finishedLotId!, quantityBags: 1 }],
      idempotencyKey: "ret-1",
      isDemo: true,
    });
    expect(ret.ok).toBe(true);
    if (!ret.ok) return;
    expect(ret.value.status).toBe("pending_qc");
    const lotAfterReturn = db
      .prepare(
        `SELECT quality_status, pending_bags, released_bags, on_hand_bags
         FROM finished_lots WHERE id = ?`,
      )
      .get(demo.finishedLotId!) as {
      quality_status: string;
      pending_bags: number;
      released_bags: number;
      on_hand_bags: number;
    };
    // P0-5：退货只加 pending，不抹掉剩余 released
    expect(lotAfterReturn.pending_bags).toBe(1);
    expect(lotAfterReturn.released_bags).toBe(15);
    expect(lotAfterReturn.on_hand_bags).toBe(16);
    expect(lotAfterReturn.quality_status).toBe("pending");

    expect(
      resolveReturnQc(db, {
        returnId: ret.value.returnId,
        decision: "released",
      }).ok,
    ).toBe(true);
    const lotAfterQc = db
      .prepare(
        `SELECT pending_bags, released_bags, quality_status FROM finished_lots WHERE id = ?`,
      )
      .get(demo.finishedLotId!) as {
      pending_bags: number;
      released_bags: number;
      quality_status: string;
    };
    expect(lotAfterQc.pending_bags).toBe(0);
    expect(lotAfterQc.released_bags).toBe(16);
    expect(lotAfterQc.quality_status).toBe("released");

    const chain = traceOrderChain(db, order.value.order.id);
    expect(chain).not.toBeNull();
    expect(chain!.some((n) => n.kind === "order")).toBe(true);
    expect(chain!.some((n) => n.kind === "shipment")).toBe(true);
    expect(chain!.some((n) => n.kind === "finished_lot")).toBe(true);

    const finishedLotId = demo.finishedLotId!;
    const lineage = traceFinishedLotLineage(db, finishedLotId);
    expect(lineage?.[0]).toMatchObject({ kind: "finished_lot", id: finishedLotId });
    expect(lineage?.some(({ kind }) => ["order", "customer", "shipment", "sales_return"].includes(kind))).toBe(false);
    expect(traceFinishedLotLineage(db, finishedLotId, "other-workspace")).toBeNull();
  });

  it("stocktake posts variance via movements; cancel releases reservation", () => {
    const db = openMemoryDatabase();
    const demo = ensureDemoCommerceCatalog(db);
    const order = createOrderDraft(db, {
      customerId: demo.customerId,
      items: [{ skuId: demo.skuId, quantityBags: 3 }],
      isDemo: true,
    });
    expect(order.ok).toBe(true);
    if (!order.ok) return;
    confirmOrder(db, order.value.order.id);
    const itemId = (
      db
        .prepare(`SELECT id FROM order_items WHERE order_id = ?`)
        .get(order.value.order.id) as { id: string }
    ).id;
    reserveFinishedGoods(db, {
      orderId: order.value.order.id,
      orderItemId: itemId,
      finishedLotId: demo.finishedLotId!,
      quantityBags: 3,
      idempotencyKey: "res-cancel",
    });
    expect(cancelOrder(db, order.value.order.id).ok).toBe(true);
    const lotAfter = db
      .prepare(`SELECT reserved_bags FROM finished_lots WHERE id = ?`)
      .get(demo.finishedLotId!) as { reserved_bags: number };
    expect(lotAfter.reserved_bags).toBe(0);

    const before = db
      .prepare(`SELECT on_hand_bags FROM finished_lots WHERE id = ?`)
      .get(demo.finishedLotId!) as { on_hand_bags: number };
    const draft = createFinishedGoodsStocktakeDraft(db, {
      lines: [
        {
          finishedLotId: demo.finishedLotId!,
          countedQty: before.on_hand_bags - 1,
          reason: "破袋",
        },
      ],
      isDemo: true,
    });
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    expect(postStocktake(db, draft.value.id).ok).toBe(true);
    const after = db
      .prepare(`SELECT on_hand_bags FROM finished_lots WHERE id = ?`)
      .get(demo.finishedLotId!) as { on_hand_bags: number };
    expect(after.on_hand_bags).toBe(before.on_hand_bags - 1);
    const mov = db
      .prepare(
        `SELECT COUNT(*) AS c FROM finished_lot_movements
         WHERE finished_lot_id = ? AND movement_type = 'stocktake_adjust'`,
      )
      .get(demo.finishedLotId!) as { c: number };
    expect(Number(mov.c)).toBe(1);
  });

  it("reverses posted green receipt via inventory service", () => {
    const db = openMemoryDatabase();
    ensureDemoRecipeCatalog(db);
    const supplier = createSupplier(db, { name: "Rev Supplier" });
    if (!supplier.ok) throw new Error("supplier");
    const profile = createGreenBeanProfile(db, {
      name: "Rev Profile",
      originCountry: "ET",
      processMethod: "水洗",
    });
    if (!profile.ok) throw new Error("profile");
    const lot = createGreenBeanLot(db, {
      profileId: profile.value.id,
      supplierId: supplier.value.id,
      supplierLotCode: "REV-1",
    });
    if (!lot.ok) throw new Error("lot");
    const location = getDefaultLocation(db)!;
    const draft = createGoodsReceiptDraft(db, {
      idempotencyKey: "rev-receipt",
      lines: [
        {
          greenBeanLotId: lot.value.id,
          locationId: location.id,
          quantityGrams: 1000,
          qualityStatus: "pending",
        },
      ],
    });
    if (!draft.ok) throw new Error("draft");
    postInventoryDocument(db, { documentId: draft.value.document.id });
    const reversed = reverseInventoryDocument(db, {
      documentId: draft.value.document.id,
      reason: "入库重量填错",
      idempotencyKey: "rev-1",
    });
    expect(reversed.ok).toBe(true);
  });
});

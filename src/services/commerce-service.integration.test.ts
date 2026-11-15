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
import { traceOrderChain } from "./trace-service";
import { ensureDemoRecipeCatalog } from "./recipe-service";

describe("commerce sprint6 integration", () => {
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
    const lot = db
      .prepare(`SELECT quality_status FROM finished_lots WHERE id = ?`)
      .get(demo.finishedLotId!) as { quality_status: string };
    expect(lot.quality_status).toBe("pending");

    expect(
      resolveReturnQc(db, {
        returnId: ret.value.returnId,
        decision: "released",
      }).ok,
    ).toBe(true);

    const chain = traceOrderChain(db, order.value.order.id);
    expect(chain).not.toBeNull();
    expect(chain!.some((n) => n.kind === "order")).toBe(true);
    expect(chain!.some((n) => n.kind === "shipment")).toBe(true);
    expect(chain!.some((n) => n.kind === "finished_lot")).toBe(true);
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

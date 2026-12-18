import { describe, expect, it } from "vitest";
import { openMemoryDatabase } from "@/db/client";
import {
  createGreenBeanLot,
  createGreenBeanProfile,
  createSupplier,
  getDefaultLocation,
} from "./catalog-service";
import {
  createGoodsReceiptDraft,
  postInventoryDocument,
  releasePendingQuantity,
} from "./inventory-service";
import {
  confirmRoastIssue,
  createRoastBatchDraft,
  finishRoastBatch,
  recordRoastEvent,
  startRoasting,
  updateRoastWeights,
} from "./roast-service";
import {
  createCuppingSession,
  ensureDefaultCuppingTemplate,
  saveCuppingDraft,
  submitCuppingSession,
  compareRoastBatches,
} from "./cupping-service";
import { createExperiment } from "./experiment-service";

import { LOCAL_OWNER_ID } from "@/lib/owner";
import {
  confirmOrder, createCustomer, createOrderDraft, getOrderDetail, listOrders,
  listShipments, postShipment, releaseFinishedLotQuality, reserveFinishedGoods,
} from "./commerce-service";
import { assessBagWeight, counterOrderNotes } from "@/lib/tablet-counter";
import { ensureDemoRecipeCatalog } from "./recipe-service";
import { runPackagingProduction } from "./production-service";
import { traceFinishedLotLineage } from "./trace-service";
import { RetailLedger } from "./mp/retail-ledger";

function seedCompletedRoast(db = openMemoryDatabase(), suffix = "A") {
  const supplier = createSupplier(db, { name: `Cup Seed ${suffix}` });
  if (!supplier.ok) throw new Error("supplier");
  const profile = createGreenBeanProfile(db, {
    name: `Profile ${suffix}`,
    originCountry: "Ethiopia",
    processMethod: "水洗",
  });
  if (!profile.ok) throw new Error("profile");
  const lot = createGreenBeanLot(db, {
    profileId: profile.value.id,
    supplierId: supplier.value.id,
    supplierLotCode: `CUP-${suffix}`,
  });
  if (!lot.ok) throw new Error("lot");
  const location = getDefaultLocation(db)!;
  const draft = createGoodsReceiptDraft(db, {
    idempotencyKey: `cup-receipt-${suffix}`,
    lines: [
      {
        greenBeanLotId: lot.value.id,
        locationId: location.id,
        quantityGrams: 10000,
        qualityStatus: "pending",
      },
    ],
  });
  if (!draft.ok) throw new Error("draft");
  postInventoryDocument(db, { documentId: draft.value.document.id });
  releasePendingQuantity(db, {
    greenBeanLotId: lot.value.id,
    locationId: location.id,
    quantityGrams: 10000,
    idempotencyKey: `cup-release-${suffix}`,
  });
  const batch = createRoastBatchDraft(db, {
    plannedInputGrams: 5000,
    lines: [
      {
        greenBeanLotId: lot.value.id,
        locationId: location.id,
        plannedGrams: 5000,
      },
    ],
  });
  if (!batch.ok) throw new Error("batch");
  confirmRoastIssue(db, {
    batchId: batch.value.batch.id,
    idempotencyKey: `cup-issue-${suffix}`,
  });
  startRoasting(db, batch.value.batch.id);
  updateRoastWeights(db, {
    batchId: batch.value.batch.id,
    actualInputGrams: 5000,
    dropOutputGrams: 4200,
    outputMeasurePoint: "drop_hot",
    lossReason: "水分散失",
  });
  recordRoastEvent(db, { batchId: batch.value.batch.id, eventType: "charge" });
  recordRoastEvent(db, { batchId: batch.value.batch.id, eventType: "drop" });
  const finished = finishRoastBatch(db, batch.value.batch.id);
  if (!finished.ok) throw new Error(`finish: ${finished.error.message}`);
  return {
    db,
    batchId: batch.value.batch.id,
    batchCode: batch.value.batch.batchCode,
    roastedLotId: finished.value.roastedLot!.id,
  };
}

describe("cupping + quality + experiment integration", () => {
  it("submits cupping and applies roasted quality with explicit confirm", () => {
    const { db, roastedLotId } = seedCompletedRoast();
    ensureDefaultCuppingTemplate(db);
    const created = createCuppingSession(db, { roastedLotId, isDemo: true });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const saved = saveCuppingDraft(db, {
      sessionId: created.value.id,
      cupperName: "演示杯测员",
      roastDays: 3,
      scores: [
        { attributeKey: "flavor", score: 8 },
        { attributeKey: "acidity", score: 7.5 },
        { attributeKey: "overall", score: 8 },
      ],
      observations: [{ kind: "defect", label: "草本", note: "仅观察，不推断病因" }],
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.value.session.totalScore).toBe(23.5);

    const blocked = submitCuppingSession(db, {
      sessionId: created.value.id,
      qualityDecision: "released",
      confirmInventoryQualityChange: false,
    });
    expect(blocked.ok).toBe(false);

    const submitted = submitCuppingSession(db, {
      sessionId: created.value.id,
      qualityDecision: "released",
      confirmInventoryQualityChange: true,
    });
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;
    expect(submitted.value.session.qualityApplied).toBe(true);
    expect(submitted.value.roastedQualityStatus).toBe("released");
  });

  it("rejects release when cupping has no scores (incomplete)", () => {
    const { db, roastedLotId } = seedCompletedRoast();
    ensureDefaultCuppingTemplate(db);
    const created = createCuppingSession(db, { roastedLotId, isDemo: true });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const incomplete = submitCuppingSession(db, {
      sessionId: created.value.id,
      qualityDecision: "released",
      confirmInventoryQualityChange: true,
    });
    expect(incomplete.ok).toBe(false);
    if (!incomplete.ok) {
      expect(incomplete.error.code).toBe("INVALID_INPUT");
      expect(incomplete.error.message).toMatch(/评分/);
    }

    const lot = db
      .prepare(`SELECT quality_status FROM roasted_lots WHERE id = ?`)
      .get(roastedLotId) as { quality_status: string };
    expect(lot.quality_status).toBe("pending");
  });

  it("compares batches and creates single-variable experiment", () => {
    const a = seedCompletedRoast();
    const b = seedCompletedRoast(a.db, "B");

    ensureDefaultCuppingTemplate(a.db);
    const session = createCuppingSession(a.db, {
      roastedLotId: a.roastedLotId,
      isDemo: true,
    });
    expect(session.ok).toBe(true);
    if (!session.ok) return;
    const scored = saveCuppingDraft(a.db, {
      sessionId: session.value.id,
      cupperName: "比较杯测员",
      roastDays: 2,
      scores: [
        { attributeKey: "flavor", score: 8 },
        { attributeKey: "acidity", score: 7.5 },
        { attributeKey: "overall", score: 8 },
      ],
    });
    expect(scored.ok).toBe(true);
    if (!scored.ok) return;
    expect(scored.value.session.status).toBe("scored");

    const compared = compareRoastBatches(a.db, [a.batchId, b.batchId]);
    expect(compared.ok).toBe(true);
    if (!compared.ok) return;
    expect(compared.value).toHaveLength(2);
    const rowA = compared.value.find((r) => r.roastBatchId === a.batchId);
    expect(rowA?.latestCuppingTotal).toBe(23.5);

    const exp = createExperiment(a.db, {
      code: `EXP-${Date.now()}`,
      title: "提高入豆温 5°C",
      hypothesis: "入豆温略升可能缩短干燥段（待杯测验证）",
      controlRoastBatchId: a.batchId,
      treatmentRoastBatchId: b.batchId,
      variables: [
        {
          name: "charge_temp",
          controlValue: "200",
          treatmentValue: "205",
          unit: "°C",
        },
        {
          name: "batch_size",
          controlValue: "5",
          treatmentValue: "5",
          unit: "kg",
        },
      ],
      isDemo: true,
    });
    expect(exp.ok).toBe(true);
    if (!exp.ok) return;
    expect(exp.value.experiment.primaryVariableName).toBe("charge_temp");
    expect(exp.value.variables.filter((v) => v.isPrimary)).toHaveLength(1);
  });
});

it("reconciles one synthetic batch from green receipt through weighed counter sale and consumer shipment", () => {
  const { db, batchId, roastedLotId } = seedCompletedRoast();
  try {
    ensureDefaultCuppingTemplate(db);
    const cup = createCuppingSession(db, { roastedLotId });
    if (!cup.ok) throw Error(cup.error.message);
    expect(saveCuppingDraft(db, {
      sessionId: cup.value.id,
      cupperName: "RC QA",
      scores: [{ attributeKey: "flavor", score: 8 }],
      observations: [],
    }).ok).toBe(true);
    expect(submitCuppingSession(db, {
      sessionId: cup.value.id,
      qualityDecision: "released",
      confirmInventoryQualityChange: true,
    }).ok).toBe(true);

    ensureDemoRecipeCatalog(db);
    const bom = db.prepare(`SELECT b.id, s.id AS sku_id, s.product_id
      FROM packaging_boms b JOIN skus s ON s.id = b.sku_id WHERE s.code = 'SKU-DEMO-227'`)
      .get() as { id: string; sku_id: string; product_id: string };
    const pack = runPackagingProduction(db, {
      packagingBomId: bom.id, roastedLotId, title: "RC QA", targetBags: 4, goodBags: 4,
      roastedUnitCostPerGramMinor: 10, idempotencyKey: "rc-pack-01",
    });
    if (!pack.ok) throw Error(pack.error.message);
    const finishedId = pack.value.outputs[0]?.finishedLotId;
    if (!finishedId) throw Error("missing finished lot");
    expect(pack.value.run.totalCostMinor).toBe(9400);
    const ledger = new RetailLedger(db, {
      studioId: "rc-local", ownerId: LOCAL_OWNER_ID, storefrontId: "rc-local", slug: "rc-local",
    }, { rateLimit: false });
    expect(ledger.bindCatalogSku({ mpSkuId: "rock_blend_1_227", productId: bom.product_id, skuId: bom.sku_id }).ok).toBe(true);
    const buyer = ledger.loginPreview({ previewSubject: "rc-buyer" }, "127.0.0.1");
    if (!buyer.ok) throw Error(buyer.error.message);
    const auth = `Bearer ${buyer.value.session}`;
    const address = ledger.createAddress(auth, {
      name: "合成收件人", phone: "13800138000", province: "上海市", city: "上海市",
      district: "徐汇区", detail: "合成地址", isDefault: true,
    }, "rc-address-01");
    if (!address.ok) throw Error(address.error.message);
    const payload = {
      items: [{ skuId: "rock_blend_1_227", quantity: 2 }],
      addressId: address.value.address.id, expectedTotalMinor: 9160,
    };
    expect(ledger.createOrder(auth, payload, "rc-order-pending").ok).toBe(false);
    expect(releaseFinishedLotQuality(db, finishedId).ok).toBe(true);
    const customer = createCustomer(db, { code: "RC-POS", name: "现场验收顾客" });
    if (!customer.ok) throw Error(customer.error.message);
    expect(assessBagWeight({ netWeightGrams: 227, readingGrams: 227, source: "manual", stable: true }).ok).toBe(true);
    const counterInput = {
      customerId: customer.value.id,
      items: [{ skuId: bom.sku_id, quantityBags: 1, unitPriceMinor: 4580 }],
      idempotencyKey: "rc-pos-order",
      notes: counterOrderNotes({ productName: "合成咖啡", skuName: "227g", quantityBags: 1,
        readingGrams: 227, source: "manual", lotCode: "RC-QA", clientKey: "rc-pos-order" }),
    };
    const counter = createOrderDraft(db, counterInput);
    if (!counter.ok) throw Error(counter.error.message);
    const duplicateCounter = createOrderDraft(db, counterInput);
    expect(duplicateCounter.ok && duplicateCounter.value.order.id).toBe(counter.value.order.id);
    expect(confirmOrder(db, counter.value.order.id).ok).toBe(true);
    const detail = getOrderDetail(db, counter.value.order.id);
    if (!detail?.items[0]) throw Error("missing counter order line");
    const line = { orderItemId: detail.items[0].id, finishedLotId: finishedId, quantityBags: 1 };
    const reservation = reserveFinishedGoods(db, { ...line, orderId: counter.value.order.id, idempotencyKey: "rc-pos-reserve" });
    if (!reservation.ok) throw Error(reservation.error.message);
    const counterShipment = {
      orderId: counter.value.order.id,
      idempotencyKey: "rc-pos-ship",
      lines: [{ ...line, reservationId: reservation.value.reservationId }],
    };
    const posted = postShipment(db, counterShipment);
    if (!posted.ok) throw Error(posted.error.message);
    const retried = postShipment(db, counterShipment);
    expect(retried.ok && retried.value.shipmentId).toBe(posted.value.shipmentId);
    expect(ledger.createOrder(auth, {
      ...payload, items: [{ skuId: "rock_blend_1_227", quantity: 4 }], expectedTotalMinor: 18320,
    }, "rc-order-shortage").ok).toBe(false);

    const order = ledger.createOrder(auth, payload, "rc-order-01");
    if (!order.ok) throw Error(order.error.message);
    const replay = ledger.createOrder(auth, payload, "rc-order-01");
    expect(replay.ok && replay.value.order.id).toBe(order.value.order.id);
    expect(order.value.order.paymentStatus).toBe("offline_pending");
    expect(ledger.advance(order.value.order.id, "已接单").ok).toBe(true);
    const ship = { carrierName: "合成承运商", trackingNumber: "RC-QA-01" };
    expect(ledger.ship(order.value.order.id, ship, "rc-ship-01").ok).toBe(true);
    const shipReplay = ledger.ship(order.value.order.id, ship, "rc-ship-01");
    expect(shipReplay.ok && shipReplay.value.idempotent).toBe(true);
    expect(db.prepare(`SELECT on_hand_bags, released_bags, reserved_bags, unit_cost_per_bag_minor
      FROM finished_lots WHERE id = ?`).get(finishedId)).toEqual({
      on_hand_bags: 1, released_bags: 1, reserved_bags: 0, unit_cost_per_bag_minor: 2350,
    });
    expect(traceFinishedLotLineage(db, finishedId)?.some((node) => node.id === batchId)).toBe(true);
    expect(listOrders(db)).toContainEqual(expect.objectContaining({ id: counter.value.order.id, status: "completed" }));
    expect(listShipments(db)).toContainEqual(expect.objectContaining({ id: posted.value.shipmentId }));
    const shipment = ledger.shipments(auth, order.value.order.id);
    expect(shipment.ok && shipment.value.items).toHaveLength(1);
  } finally {
    db.close();
  }
});

import { describe, expect, it } from "vitest";
import { openMemoryDatabase } from "@/db/client";
import { findForbiddenJsonTokens, findForbiddenKeys } from "@/domain/mp/whitelist";
import { RetailLedger, type RetailScope } from "./retail-ledger";

const scopeA: RetailScope = {
  studioId: "studio-a",
  ownerId: "owner-a",
  storefrontId: "sf-a",
  slug: "sf-a",
};

const scopeB: RetailScope = {
  studioId: "studio-b",
  ownerId: "owner-b",
  storefrontId: "sf-b",
  slug: "sf-b",
};

const address = {
  name: "陈一",
  phone: "13800138000",
  province: "上海市",
  city: "上海市",
  district: "徐汇区",
  detail: "演示路 1 号",
  isDefault: true,
};

function insertSku(
  ledger: RetailLedger,
  input: { ownerId: string; productId: string; skuId: string; name: string; grams: number; unit: string },
) {
  const now = "2026-12-01T00:00:00.000Z";
  ledger.db
    .prepare(
      `INSERT INTO products (id, owner_id, code, name, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`,
    )
    .run(input.productId, input.ownerId, input.productId, input.name, now, now);
  ledger.db
    .prepare(
      `INSERT INTO skus (id, owner_id, product_id, code, name, net_weight_grams, unit_label, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(input.skuId, input.ownerId, input.productId, input.skuId, input.name, input.grams, input.unit, now, now);
}

function insertLot(ledger: RetailLedger, ownerId: string, skuId: string, lotId: string, bags: number, createdAt: string) {
  ledger.db
    .prepare(
      `INSERT INTO finished_lots (
         id, owner_id, sku_id, lot_code, quality_status, on_hand_bags, pending_bags, released_bags,
         rejected_bags, quarantined_bags, reserved_bags, is_demo, created_at, updated_at
       ) VALUES (?, ?, ?, ?, 'released', ?, 0, ?, 0, 0, 0, 0, ?, ?)`,
    )
    .run(lotId, ownerId, skuId, lotId, bags, bags, createdAt, createdAt);
}

function login(ledger: RetailLedger, subject: string) {
  const result = ledger.loginPreview({ previewSubject: subject }, "127.0.0.1");
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("login failed");
  return result.value.session;
}

describe("retail ledger on finished lots", () => {
  it("does not map by product name and reserves only an explicit sku", () => {
    const db = openMemoryDatabase("owner-a");
    const ledger = new RetailLedger(db, scopeA, { rateLimit: false, now: () => Date.parse("2026-12-02T00:00:00.000Z") });
    insertSku(ledger, {
      ownerId: "owner-a",
      productId: "prod-named",
      skuId: "sku-named",
      name: "经济 · 岩石拼配 1",
      grams: 250,
      unit: "袋",
    });
    insertLot(ledger, "owner-a", "sku-named", "lot-named", 4, "2026-12-01T00:00:00.000Z");
    const session = login(ledger, "buyer-a");
    const createdAddress = ledger.createAddress(`Bearer ${session}`, address, "addr-key-0001");
    expect(createdAddress.ok).toBe(true);
    if (!createdAddress.ok) return;
    const unmapped = ledger.createOrder(
      `Bearer ${session}`,
      {
        items: [{ skuId: "rock_blend_1_227", quantity: 1, unitPriceMinor: 1 }],
        addressId: createdAddress.value.address.id,
        expectedTotalMinor: 4580,
      },
      "order-key-0001",
    );
    expect(unmapped.ok).toBe(false);
    if (unmapped.ok) return;
    expect(unmapped.error.code).toBe("PRODUCT_UNAVAILABLE");
    const reserved = ledger.db.prepare(`SELECT reserved_bags FROM finished_lots WHERE id = 'lot-named'`).get() as {
      reserved_bags: number;
    };
    expect(reserved.reserved_bags).toBe(0);

    const wrongWeight = ledger.bindCatalogSku({
      mpSkuId: "rock_blend_1_227",
      productId: "prod-named",
      skuId: "sku-named",
    });
    expect(wrongWeight.ok).toBe(false);

    insertSku(ledger, {
      ownerId: "owner-a",
      productId: "prod-real",
      skuId: "sku-real",
      name: "内部规格，不是菜单名",
      grams: 227,
      unit: "袋",
    });
    insertLot(ledger, "owner-a", "sku-real", "lot-old", 1, "2026-12-01T00:00:00.000Z");
    insertLot(ledger, "owner-a", "sku-real", "lot-new", 3, "2026-12-03T00:00:00.000Z");
    expect(
      ledger.bindCatalogSku({ mpSkuId: "rock_blend_1_227", productId: "prod-real", skuId: "sku-real" }).ok,
    ).toBe(true);

    const other = new RetailLedger(db, scopeB, { rateLimit: false, now: () => Date.parse("2026-12-02T00:00:00.000Z") });
    insertSku(other, {
      ownerId: "owner-b",
      productId: "prod-b",
      skuId: "sku-b",
      name: "另一个工作室",
      grams: 227,
      unit: "袋",
    });
    insertLot(other, "owner-b", "sku-b", "lot-b", 5, "2026-12-01T00:00:00.000Z");

    const first = ledger.createOrder(
      `Bearer ${session}`,
      {
        items: [{ skuId: "rock_blend_1_227", quantity: 2, unitPriceMinor: 1 }],
        addressId: createdAddress.value.address.id,
        expectedTotalMinor: 9160,
      },
      "order-key-0002",
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.order.paymentStatus).toBe("offline_pending");
    expect(first.value.order.totalMinor).toBe(9160);
    expect(first.value.order.items[0]?.productName).toBe("经济 · 岩石拼配 1");
    expect(JSON.stringify(first.value)).not.toContain("sku-real");
    expect(JSON.stringify(first.value)).not.toContain("lot-old");
    expect(findForbiddenKeys(first.value)).toEqual([]);
    expect(findForbiddenJsonTokens(JSON.stringify(first.value))).toEqual([]);

    const again = ledger.createOrder(
      `Bearer ${session}`,
      {
        items: [{ skuId: "rock_blend_1_227", quantity: 2 }],
        addressId: createdAddress.value.address.id,
        expectedTotalMinor: 9160,
      },
      "order-key-0002",
    );
    expect(again.ok && again.value.idempotent).toBe(true);
    const lots = ledger.db
      .prepare(`SELECT id, reserved_bags, on_hand_bags FROM finished_lots WHERE sku_id = 'sku-real' ORDER BY created_at`)
      .all() as Array<{ id: string; reserved_bags: number; on_hand_bags: number }>;
    expect(lots).toEqual([
      { id: "lot-old", reserved_bags: 1, on_hand_bags: 1 },
      { id: "lot-new", reserved_bags: 1, on_hand_bags: 3 },
    ]);
    const otherLot = ledger.db.prepare(`SELECT reserved_bags FROM finished_lots WHERE id = 'lot-b'`).get() as {
      reserved_bags: number;
    };
    expect(otherLot.reserved_bags).toBe(0);

    const soldOut = ledger.createOrder(
      `Bearer ${session}`,
      {
        items: [{ skuId: "rock_blend_1_227", quantity: 3 }],
        addressId: createdAddress.value.address.id,
        expectedTotalMinor: 13740,
      },
      "order-key-0003",
    );
    expect(soldOut.ok).toBe(false);
    if (soldOut.ok) return;
    expect(soldOut.error.code).toBe("INSUFFICIENT_STOCK");
    expect(
      (ledger.db.prepare(`SELECT COUNT(*) AS n FROM mp_orders`).get() as { n: number }).n,
    ).toBe(1);
  });

  it("releases unfulfilled bags on cancel and deducts them only when the merchant ships", () => {
    const db = openMemoryDatabase("owner-a");
    const ledger = new RetailLedger(db, scopeA, { rateLimit: false, now: () => Date.parse("2026-12-02T00:00:00.000Z") });
    insertSku(ledger, {
      ownerId: "owner-a",
      productId: "prod-real",
      skuId: "sku-real",
      name: "内部规格",
      grams: 227,
      unit: "袋",
    });
    insertLot(ledger, "owner-a", "sku-real", "lot-1", 4, "2026-12-01T00:00:00.000Z");
    expect(ledger.bindCatalogSku({ mpSkuId: "rock_blend_1_227", productId: "prod-real", skuId: "sku-real" }).ok).toBe(true);
    const session = login(ledger, "buyer-ship");
    const otherSession = login(ledger, "buyer-other");
    const createdAddress = ledger.createAddress(`Bearer ${session}`, address, "addr-key-0008");
    expect(createdAddress.ok).toBe(true);
    if (!createdAddress.ok) return;
    const secondAddress = ledger.createAddress(
      `Bearer ${session}`,
      { ...address, detail: "演示路 2 号", isDefault: true },
      "addr-key-0009",
    );
    expect(secondAddress.ok).toBe(true);
    const defaults = ledger.listAddresses(`Bearer ${session}`);
    expect(defaults.ok).toBe(true);
    if (!defaults.ok) return;
    expect(defaults.value.items.filter((item) => item.isDefault)).toHaveLength(1);

    const created = ledger.createOrder(
      `Bearer ${session}`,
      {
        items: [{ skuId: "rock_blend_1_227", quantity: 2 }],
        addressId: createdAddress.value.address.id,
        expectedTotalMinor: 9160,
      },
      "order-key-0010",
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(ledger.getOrder(`Bearer ${otherSession}`, created.value.order.id).ok).toBe(false);

    const tooEarly = ledger.ship(created.value.order.id, { carrierName: "顺丰", trackingNumber: "SF1" }, "ship-key-0001");
    expect(tooEarly.ok).toBe(false);
    const accepted = ledger.advance(created.value.order.id, "已接单");
    expect(accepted.ok).toBe(true);
    const seen = ledger.getOrder(`Bearer ${session}`, created.value.order.id);
    expect(seen.ok && seen.value.order.externalStatus).toBe("已接单");

    const reservation = ledger.db
      .prepare(`SELECT id, quantity_bags FROM mp_order_reservations WHERE order_id = ?`)
      .get(created.value.order.id) as { id: string; quantity_bags: number };
    const partial = ledger.ship(
      created.value.order.id,
      { carrierName: "顺丰", trackingNumber: "SF100", lines: [{ reservationId: reservation.id, quantityBags: 1 }] },
      "ship-key-0002",
    );
    expect(partial.ok).toBe(true);
    const replay = ledger.ship(
      created.value.order.id,
      { carrierName: "顺丰", trackingNumber: "SF100", lines: [{ reservationId: reservation.id, quantityBags: 1 }] },
      "ship-key-0002",
    );
    expect(replay.ok && replay.value.idempotent).toBe(true);
    const afterPartial = ledger.db.prepare(`SELECT on_hand_bags, released_bags, reserved_bags FROM finished_lots WHERE id = 'lot-1'`).get() as {
      on_hand_bags: number;
      released_bags: number;
      reserved_bags: number;
    };
    expect(afterPartial).toEqual({ on_hand_bags: 3, released_bags: 3, reserved_bags: 1 });

    const rest = ledger.ship(created.value.order.id, { carrierName: "顺丰", trackingNumber: "SF200" }, "ship-key-0003");
    expect(rest.ok).toBe(true);
    const afterAll = ledger.db.prepare(`SELECT on_hand_bags, released_bags, reserved_bags FROM finished_lots WHERE id = 'lot-1'`).get() as {
      on_hand_bags: number;
      released_bags: number;
      reserved_bags: number;
    };
    expect(afterAll).toEqual({ on_hand_bags: 2, released_bags: 2, reserved_bags: 0 });
    const shipments = ledger.shipments(`Bearer ${session}`, created.value.order.id);
    expect(shipments.ok).toBe(true);
    if (!shipments.ok) return;
    expect(shipments.value.items).toHaveLength(2);
    expect(JSON.stringify(shipments.value)).not.toContain("lot-1");
    expect(findForbiddenKeys(shipments.value)).toEqual([]);

    const blockedCancel = ledger.cancelOrder(`Bearer ${session}`, created.value.order.id, "cancel-key-0001");
    expect(blockedCancel.ok).toBe(false);

    const fresh = ledger.createOrder(
      `Bearer ${session}`,
      {
        items: [{ skuId: "rock_blend_1_227", quantity: 1 }],
        addressId: createdAddress.value.address.id,
        expectedTotalMinor: 4580,
      },
      "order-key-0011",
    );
    expect(fresh.ok).toBe(true);
    if (!fresh.ok) return;
    const cancelled = ledger.cancelOrder(`Bearer ${session}`, fresh.value.order.id, "cancel-key-0002");
    const cancelledAgain = ledger.cancelOrder(`Bearer ${session}`, fresh.value.order.id, "cancel-key-0002");
    expect(cancelled.ok && cancelledAgain.ok && cancelledAgain.value.idempotent).toBe(true);
    const afterCancel = ledger.db.prepare(`SELECT reserved_bags, on_hand_bags FROM finished_lots WHERE id = 'lot-1'`).get() as {
      reserved_bags: number;
      on_hand_bags: number;
    };
    expect(afterCancel).toEqual({ reserved_bags: 0, on_hand_bags: 2 });

    const removed = ledger.deleteAddress(`Bearer ${session}`, secondAddress.ok ? secondAddress.value.address.id : "");
    expect(removed.ok).toBe(true);
    const left = ledger.listAddresses(`Bearer ${session}`);
    expect(left.ok).toBe(true);
    if (!left.ok) return;
    expect(left.value.items.filter((item) => item.isDefault)).toHaveLength(1);
  });

  it("keeps a session inside its studio", () => {
    const db = openMemoryDatabase("owner-a");
    const ledger = new RetailLedger(db, scopeA, { rateLimit: false });
    const other = new RetailLedger(db, scopeB, { rateLimit: false });
    const session = login(ledger, "scoped-user");
    expect(other.me(`Bearer ${session}`).ok).toBe(false);
    const row = ledger.db.prepare(`SELECT studio_id, owner_id, storefront_id FROM mp_customer_sessions`).get() as {
      studio_id: string;
      owner_id: string;
      storefront_id: string;
    };
    expect(row).toEqual({ studio_id: "studio-a", owner_id: "owner-a", storefront_id: "sf-a" });
    const refreshed = ledger.refresh({ refreshToken: "mpr_missing_token_value" });
    expect(refreshed.ok).toBe(false);
  });
});

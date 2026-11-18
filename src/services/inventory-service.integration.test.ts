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
  listMovements,
  postInventoryDocument,
  rebuildBalanceFromMovements,
  releaseReservedQuantity,
  reserveReleasedQuantity,
  reverseInventoryDocument,
  releasePendingQuantity,
  returnReleasedStock,
  issueReleasedStock,
} from "./inventory-service";

function seedLot() {
  const db = openMemoryDatabase();
  const supplier = createSupplier(db, { name: "Horizon Trading" });
  expect(supplier.ok).toBe(true);
  if (!supplier.ok) throw new Error("supplier");
  const profile = createGreenBeanProfile(db, {
    name: "Ethiopia Sidama",
    originCountry: "Ethiopia",
    region: "Sidama",
    processMethod: "水洗",
    variety: "74110",
  });
  expect(profile.ok).toBe(true);
  if (!profile.ok) throw new Error("profile");
  const lot = createGreenBeanLot(db, {
    profileId: profile.value.id,
    supplierId: supplier.value.id,
    supplierLotCode: "ET-SD-2026-08",
    moisturePercent: 11.2,
    moistureMethod: "实测",
  });
  expect(lot.ok).toBe(true);
  if (!lot.ok) throw new Error("lot");
  const location = getDefaultLocation(db);
  expect(location).not.toBeNull();
  return { db, lot: lot.value, location: location! };
}

describe("inventory posting integration", () => {
  it("posts receipt once and only once with idempotent replay", () => {
    const { db, lot, location } = seedLot();
    const draft = createGoodsReceiptDraft(db, {
      idempotencyKey: "receipt-10000",
      lines: [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          quantityGrams: 10000,
          qualityStatus: "pending",
        },
      ],
    });
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;

    const first = postInventoryDocument(db, { documentId: draft.value.document.id });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.balances[0]?.onHandGrams).toBe(10000);
    expect(first.value.balances[0]?.pendingQty).toBe(10000);

    const second = postInventoryDocument(db, {
      documentId: draft.value.document.id,
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.warnings.some((w) => w.includes("幂等"))).toBe(true);

    const movements = listMovements(db);
    expect(movements.filter((m) => m.movementType === "goods_receipt")).toHaveLength(
      1,
    );
  });

  it("creates draft idempotently by idempotency key", () => {
    const { db, lot, location } = seedLot();
    const a = createGoodsReceiptDraft(db, {
      idempotencyKey: "same-key",
      lines: [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          quantityGrams: 1000,
          qualityStatus: "pending",
        },
      ],
    });
    const b = createGoodsReceiptDraft(db, {
      idempotencyKey: "same-key",
      lines: [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          quantityGrams: 9999,
          qualityStatus: "released",
        },
      ],
    });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(b.value.document.id).toBe(a.value.document.id);
    expect(b.value.lines[0]?.quantityGrams).toBe(1000);
  });

  it("reverses a posted receipt and keeps original movement", () => {
    const { db, lot, location } = seedLot();
    const draft = createGoodsReceiptDraft(db, {
      idempotencyKey: "receipt-to-reverse",
      lines: [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          quantityGrams: 5000,
          qualityStatus: "pending",
        },
      ],
    });
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    const posted = postInventoryDocument(db, {
      documentId: draft.value.document.id,
    });
    expect(posted.ok).toBe(true);
    if (!posted.ok) return;

    const reversed = reverseInventoryDocument(db, {
      documentId: draft.value.document.id,
      reason: "重量填错",
      idempotencyKey: "reverse-receipt-to-reverse",
    });
    expect(reversed.ok).toBe(true);
    if (!reversed.ok) return;
    expect(reversed.value.original.status).toBe("reversed");
    expect(reversed.value.reversal.status).toBe("posted");

    const rebuilt = rebuildBalanceFromMovements(
      db,
      lot.ownerId,
      lot.id,
      location.id,
    );
    expect(rebuilt.ok).toBe(true);
    if (rebuilt.ok) {
      expect(rebuilt.value.onHandGrams).toBe(0);
      expect(rebuilt.value.pendingQty).toBe(0);
    }

    const movements = listMovements(db);
    expect(movements.some((m) => m.movementType === "goods_receipt")).toBe(true);
    expect(
      movements.some((m) => m.movementType === "goods_receipt_reversal"),
    ).toBe(true);
  });

  it("quality release then reservation respects available qty", () => {
    const { db, lot, location } = seedLot();
    const draft = createGoodsReceiptDraft(db, {
      idempotencyKey: "receipt-release-reserve",
      lines: [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          quantityGrams: 10000,
          qualityStatus: "pending",
        },
      ],
    });
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    expect(
      postInventoryDocument(db, { documentId: draft.value.document.id }).ok,
    ).toBe(true);

    const released = releasePendingQuantity(db, {
      greenBeanLotId: lot.id,
      locationId: location.id,
      quantityGrams: 8000,
      idempotencyKey: "release-8000",
    });
    expect(released.ok).toBe(true);
    if (!released.ok) return;
    expect(released.value.balance.releasedQty).toBe(8000);
    expect(released.value.balance.pendingQty).toBe(2000);
    expect(released.value.balance.onHandGrams).toBe(10000);

    // 双击/重试用同一幂等键：只扣/放行一次
    const retry = releasePendingQuantity(db, {
      greenBeanLotId: lot.id,
      locationId: location.id,
      quantityGrams: 8000,
      idempotencyKey: "release-8000",
    });
    expect(retry.ok).toBe(true);
    if (!retry.ok) return;
    expect(retry.warnings.some((w) => w.includes("幂等"))).toBe(true);
    expect(retry.value.balance.releasedQty).toBe(8000);
    expect(retry.value.balance.pendingQty).toBe(2000);

    const reserved = reserveReleasedQuantity(db, {
      greenBeanLotId: lot.id,
      locationId: location.id,
      quantityGrams: 3000,
      idempotencyKey: "reserve-3000",
    });
    expect(reserved.ok).toBe(true);
    if (!reserved.ok) return;
    expect(reserved.value.balance.reservedQty).toBe(3000);
    expect(reserved.value.balance.onHandGrams).toBe(10000);

    const over = reserveReleasedQuantity(db, {
      greenBeanLotId: lot.id,
      locationId: location.id,
      quantityGrams: 6000,
      idempotencyKey: "reserve-too-much",
    });
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.error.code).toBe("INSUFFICIENT_STOCK");
  });

  it("serializes concurrent reservations so stock never goes negative", async () => {
    const { db, lot, location } = seedLot();
    const draft = createGoodsReceiptDraft(db, {
      idempotencyKey: "receipt-for-concurrency",
      lines: [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          quantityGrams: 1000,
          qualityStatus: "released",
        },
      ],
    });
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    expect(
      postInventoryDocument(db, { documentId: draft.value.document.id }).ok,
    ).toBe(true);

    const tasks = Array.from({ length: 8 }, (_, i) =>
      Promise.resolve().then(() =>
        reserveReleasedQuantity(db, {
          greenBeanLotId: lot.id,
          locationId: location.id,
          quantityGrams: 300,
          idempotencyKey: `concurrent-reserve-${i}`,
        }),
      ),
    );

    const results = await Promise.all(tasks);
    const successes = results.filter((r) => r.ok);
    const failures = results.filter((r) => !r.ok);
    // 1000 / 300 => 最多 3 笔成功
    expect(successes.length).toBe(3);
    expect(failures.length).toBe(5);

    const rebuilt = rebuildBalanceFromMovements(
      db,
      lot.ownerId,
      lot.id,
      location.id,
    );
    expect(rebuilt.ok).toBe(true);
    if (rebuilt.ok) {
      expect(rebuilt.value.reservedQty).toBe(900);
      expect(rebuilt.value.onHandGrams).toBe(1000);
      expect(rebuilt.value.releasedQty).toBe(1000);
    }
  });

  it("P1-2: return stock capped by issue document and lot/location", () => {
    const { db, lot, location } = seedLot();
    const draft = createGoodsReceiptDraft(db, {
      idempotencyKey: "receipt-for-return-cap",
      lines: [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          quantityGrams: 5000,
          qualityStatus: "released",
        },
      ],
    });
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    expect(
      postInventoryDocument(db, { documentId: draft.value.document.id }).ok,
    ).toBe(true);

    const issued = issueReleasedStock(db, {
      greenBeanLotId: lot.id,
      locationId: location.id,
      quantityGrams: 1000,
      idempotencyKey: "issue-for-return-cap",
    });
    expect(issued.ok).toBe(true);
    if (!issued.ok) return;

    expect(
      returnReleasedStock(db, {
        greenBeanLotId: lot.id,
        locationId: location.id,
        quantityGrams: 800,
        idempotencyKey: "ret-1",
        referenceDocumentId: issued.value.document.id,
      }).ok,
    ).toBe(true);

    const over = returnReleasedStock(db, {
      greenBeanLotId: lot.id,
      locationId: location.id,
      quantityGrams: 300,
      idempotencyKey: "ret-over",
      referenceDocumentId: issued.value.document.id,
    });
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.error.code).toBe("INSUFFICIENT_STOCK");
  });

  it("releases green bean reservation and rebuilds with reservation_release", () => {
    const { db, lot, location } = seedLot();
    const draft = createGoodsReceiptDraft(db, {
      idempotencyKey: "receipt-for-release-res",
      lines: [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          quantityGrams: 2000,
          qualityStatus: "released",
        },
      ],
    });
    if (!draft.ok) throw new Error("draft");
    postInventoryDocument(db, { documentId: draft.value.document.id });
    expect(
      reserveReleasedQuantity(db, {
        greenBeanLotId: lot.id,
        locationId: location.id,
        quantityGrams: 500,
        idempotencyKey: "res-then-release",
      }).ok,
    ).toBe(true);
    expect(
      releaseReservedQuantity(db, {
        greenBeanLotId: lot.id,
        locationId: location.id,
        quantityGrams: 500,
        idempotencyKey: "release-res-1",
      }).ok,
    ).toBe(true);
    const rebuilt = rebuildBalanceFromMovements(
      db,
      lot.ownerId,
      lot.id,
      location.id,
    );
    expect(rebuilt.ok).toBe(true);
    if (rebuilt.ok) {
      expect(rebuilt.value.reservedQty).toBe(0);
      expect(rebuilt.value.releasedQty).toBe(2000);
    }
  });

  it("rebuild fails on unknown movement type", () => {
    const { db, lot, location } = seedLot();
    const draft = createGoodsReceiptDraft(db, {
      idempotencyKey: "receipt-unknown-move",
      lines: [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          quantityGrams: 100,
          qualityStatus: "pending",
        },
      ],
    });
    if (!draft.ok) throw new Error("draft");
    postInventoryDocument(db, { documentId: draft.value.document.id });
    db.prepare(
      `INSERT INTO inventory_movements
       (id, owner_id, document_id, document_line_id, green_bean_lot_id, location_id,
        movement_type, quantity_grams, quality_status, direction, balance_after_on_hand, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, 'alien_type', 1, 'pending', 'in', 101, ?)`,
    ).run(
      crypto.randomUUID(),
      lot.ownerId,
      draft.value.document.id,
      lot.id,
      location.id,
      new Date().toISOString(),
    );
    const rebuilt = rebuildBalanceFromMovements(
      db,
      lot.ownerId,
      lot.id,
      location.id,
    );
    expect(rebuilt.ok).toBe(false);
  });

  it("P0-1: reverse after quality release rolls back partial reversal writes", () => {
    const { db, lot, location } = seedLot();
    const draft = createGoodsReceiptDraft(db, {
      idempotencyKey: "receipt-then-release-reverse",
      lines: [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          quantityGrams: 5000,
          qualityStatus: "pending",
        },
      ],
    });
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    expect(
      postInventoryDocument(db, { documentId: draft.value.document.id }).ok,
    ).toBe(true);
    expect(
      releasePendingQuantity(db, {
        greenBeanLotId: lot.id,
        locationId: location.id,
        quantityGrams: 5000,
        idempotencyKey: "release-all-for-reverse-fail",
      }).ok,
    ).toBe(true);

    const beforeDocs = (
      db
        .prepare(`SELECT COUNT(*) AS c FROM inventory_documents`)
        .get() as { c: number }
    ).c;
    const beforeMoves = (
      db
        .prepare(`SELECT COUNT(*) AS c FROM inventory_movements`)
        .get() as { c: number }
    ).c;

    // 原单质量层已是 pending 行，放行后 pending=0；冲销按原行 pending 扣会失败
    const reversed = reverseInventoryDocument(db, {
      documentId: draft.value.document.id,
      reason: "放行后不可按 pending 冲销",
      idempotencyKey: "reverse-should-fully-rollback",
    });
    expect(reversed.ok).toBe(false);
    if (!reversed.ok) {
      expect(reversed.error.code).toBe("INSUFFICIENT_STOCK");
    }

    const afterDocs = (
      db
        .prepare(`SELECT COUNT(*) AS c FROM inventory_documents`)
        .get() as { c: number }
    ).c;
    const afterMoves = (
      db
        .prepare(`SELECT COUNT(*) AS c FROM inventory_movements`)
        .get() as { c: number }
    ).c;
    expect(afterDocs).toBe(beforeDocs);
    expect(afterMoves).toBe(beforeMoves);

    const original = db
      .prepare(`SELECT status FROM inventory_documents WHERE id = ?`)
      .get(draft.value.document.id) as { status: string };
    expect(original.status).toBe("posted");

    const rebuilt = rebuildBalanceFromMovements(
      db,
      lot.ownerId,
      lot.id,
      location.id,
    );
    expect(rebuilt.ok).toBe(true);
    if (rebuilt.ok) {
      expect(rebuilt.value.onHandGrams).toBe(5000);
      expect(rebuilt.value.releasedQty).toBe(5000);
      expect(rebuilt.value.pendingQty).toBe(0);
    }
  });

  it("balance projection matches rebuild from movements", () => {
    const { db, lot, location } = seedLot();
    const draft = createGoodsReceiptDraft(db, {
      idempotencyKey: "rebuild-check",
      lines: [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          quantityGrams: 4200,
          qualityStatus: "pending",
        },
      ],
    });
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    const posted = postInventoryDocument(db, {
      documentId: draft.value.document.id,
    });
    expect(posted.ok).toBe(true);
    if (!posted.ok) return;

    expect(
      releasePendingQuantity(db, {
        greenBeanLotId: lot.id,
        locationId: location.id,
        quantityGrams: 1200,
        idempotencyKey: "rebuild-release",
      }).ok,
    ).toBe(true);
    expect(
      reserveReleasedQuantity(db, {
        greenBeanLotId: lot.id,
        locationId: location.id,
        quantityGrams: 400,
        idempotencyKey: "rebuild-reserve",
      }).ok,
    ).toBe(true);

    const projected = posted.value.balances[0];
    const live = db
      .prepare(
        `SELECT * FROM inventory_balances WHERE green_bean_lot_id = ? AND location_id = ?`,
      )
      .get(lot.id, location.id) as {
      on_hand_grams: number;
      released_qty: number;
      pending_qty: number;
      reserved_qty: number;
    };

    const rebuilt = rebuildBalanceFromMovements(
      db,
      lot.ownerId,
      lot.id,
      location.id,
    );
    expect(rebuilt.ok).toBe(true);
    if (!rebuilt.ok) return;
    expect(rebuilt.value.onHandGrams).toBe(live.on_hand_grams);
    expect(rebuilt.value.releasedQty).toBe(live.released_qty);
    expect(rebuilt.value.pendingQty).toBe(live.pending_qty);
    expect(rebuilt.value.reservedQty).toBe(live.reserved_qty);
    expect(projected).toBeTruthy();
  });
});

import { describe, expect, it } from "vitest";
import { openMemoryDatabase } from "@/db/client";
import { multiLineIssueRefusal } from "@/domain/efficiency";
import {
  createGreenBeanLot,
  createGreenBeanProfile,
  createSupplier,
  getDefaultLocation,
} from "./catalog-service";
import {
  createGoodsReceiptDraft,
  postInventoryDocument,
  rebuildBalanceFromMovements,
  releasePendingQuantity,
} from "./inventory-service";
import {
  confirmRoastIssue,
  createRoastBatchDraft,
  getRoastBatchDetail,
} from "./roast-service";

function releasedLot(
  db: ReturnType<typeof openMemoryDatabase>,
  code: string,
  grams: number,
) {
  const supplier = createSupplier(db, { name: `供应商-${code}` });
  if (!supplier.ok) throw new Error(supplier.error.message);
  const profile = createGreenBeanProfile(db, {
    name: code,
    originCountry: "ET",
    processMethod: "水洗",
  });
  if (!profile.ok) throw new Error(profile.error.message);
  const lot = createGreenBeanLot(db, {
    profileId: profile.value.id,
    supplierId: supplier.value.id,
    supplierLotCode: code,
  });
  if (!lot.ok) throw new Error(lot.error.message);
  const location = getDefaultLocation(db);
  if (!location) throw new Error("location");
  const draft = createGoodsReceiptDraft(db, {
    idempotencyKey: `ml-receipt-${code}`,
    lines: [
      {
        greenBeanLotId: lot.value.id,
        locationId: location.id,
        quantityGrams: grams,
        qualityStatus: "pending",
      },
    ],
  });
  if (!draft.ok) throw new Error(draft.error.message);
  const posted = postInventoryDocument(db, { documentId: draft.value.document.id });
  if (!posted.ok) throw new Error(posted.error.message);
  const released = releasePendingQuantity(db, {
    greenBeanLotId: lot.value.id,
    locationId: location.id,
    quantityGrams: grams,
    idempotencyKey: `ml-release-${code}`,
  });
  if (!released.ok) throw new Error(released.error.message);
  return { lot: lot.value, location };
}

function onHand(
  db: ReturnType<typeof openMemoryDatabase>,
  ownerId: string,
  lotId: string,
  locationId: string,
) {
  const balance = rebuildBalanceFromMovements(db, ownerId, lotId, locationId);
  if (!balance.ok) throw new Error(balance.error.message);
  return balance.value.onHandGrams;
}

describe("multi-lot issue through the existing transaction", () => {
  it("deducts each lot by its planned grams when both lines fit", () => {
    const db = openMemoryDatabase();
    const a = releasedLot(db, "LOT-A", 10000);
    const b = releasedLot(db, "LOT-B", 8000);
    const draft = createRoastBatchDraft(db, {
      plannedInputGrams: 5000,
      operatorName: "夹具",
      lines: [
        { greenBeanLotId: a.lot.id, locationId: a.location.id, plannedGrams: 2000 },
        { greenBeanLotId: b.lot.id, locationId: b.location.id, plannedGrams: 3000 },
      ],
    });
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    expect(onHand(db, a.lot.ownerId, a.lot.id, a.location.id)).toBe(10000);
    expect(onHand(db, b.lot.ownerId, b.lot.id, b.location.id)).toBe(8000);

    const issued = confirmRoastIssue(db, {
      batchId: draft.value.batch.id,
      idempotencyKey: "ml-happy",
    });
    expect(issued.ok).toBe(true);
    if (!issued.ok) return;
    expect(issued.value.batch.status).toBe("ready");
    expect(onHand(db, a.lot.ownerId, a.lot.id, a.location.id)).toBe(8000);
    expect(onHand(db, b.lot.ownerId, b.lot.id, b.location.id)).toBe(5000);
    expect(
      issued.value.inputs.reduce((sum, line) => sum + line.issuedGrams, 0),
    ).toBe(5000);
  });

  // 合并 r8.2（23da9c1 P0-1：withTransaction 遇 Result.err 回滚）后，核心已整单回滚。
  // HTTP / UI 仍对多行领料 409 拦截，本测试只锁定核心不再留下第一行扣账。
  it("rolls back the first line when the second line is short (r8.2 P0-1)", () => {
    const db = openMemoryDatabase();
    const a = releasedLot(db, "LOT-A2", 5000);
    const b = releasedLot(db, "LOT-B2", 1000);
    const draft = createRoastBatchDraft(db, {
      plannedInputGrams: 5000,
      operatorName: "夹具",
      lines: [
        { greenBeanLotId: a.lot.id, locationId: a.location.id, plannedGrams: 3000 },
        { greenBeanLotId: b.lot.id, locationId: b.location.id, plannedGrams: 2000 },
      ],
    });
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    const issued = confirmRoastIssue(db, {
      batchId: draft.value.batch.id,
      idempotencyKey: "ml-short",
    });
    expect(issued.ok).toBe(false);
    if (issued.ok) return;
    expect(issued.error.code).toBe("INSUFFICIENT_STOCK");
    expect(onHand(db, a.lot.ownerId, a.lot.id, a.location.id)).toBe(5000);
    expect(onHand(db, b.lot.ownerId, b.lot.id, b.location.id)).toBe(1000);
    const after = getRoastBatchDetail(db, draft.value.batch.id, a.lot.ownerId);
    expect(after.ok).toBe(true);
    if (!after.ok) return;
    expect(after.value.batch.status).toBe("draft");
    expect(after.value.inputs.every((line) => line.issuedGrams === 0)).toBe(true);
    expect(after.value.inputs.every((line) => !line.issueDocumentId)).toBe(true);
    expect(multiLineIssueRefusal(2)).toBeTruthy();
  });
});

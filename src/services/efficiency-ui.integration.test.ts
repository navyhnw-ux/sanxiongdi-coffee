import { describe, expect, it } from "vitest";
import { openMemoryDatabase } from "@/db/client";
import { copySafeRoastDraft, planRoastLines } from "@/domain/efficiency";
import { loadRoastListRows } from "@/lib/load-efficiency";
import {
  createGreenBeanLot,
  createGreenBeanProfile,
  createSupplier,
  getDefaultLocation,
  listGreenLotsWithBalances,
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
  startRoasting,
  updateRoastWeights,
} from "./roast-service";

function seedReleased(grams: number, code: string) {
  const db = openMemoryDatabase();
  const supplier = createSupplier(db, { name: "隔离夹具供应商" });
  if (!supplier.ok) throw new Error("supplier");
  const profile = createGreenBeanProfile(db, {
    name: "夹具豆",
    originCountry: "ET",
    processMethod: "水洗",
  });
  if (!profile.ok) throw new Error("profile");
  const lot = createGreenBeanLot(db, {
    profileId: profile.value.id,
    supplierId: supplier.value.id,
    supplierLotCode: code,
  });
  if (!lot.ok) throw new Error("lot");
  const location = getDefaultLocation(db)!;
  const draft = createGoodsReceiptDraft(db, {
    idempotencyKey: `eff-receipt-${code}`,
    lines: [
      {
        greenBeanLotId: lot.value.id,
        locationId: location.id,
        quantityGrams: grams,
        qualityStatus: "pending",
      },
    ],
  });
  if (!draft.ok) throw new Error("receipt");
  const posted = postInventoryDocument(db, { documentId: draft.value.document.id });
  if (!posted.ok) throw new Error("post");
  const released = releasePendingQuantity(db, {
    greenBeanLotId: lot.value.id,
    locationId: location.id,
    quantityGrams: grams,
    idempotencyKey: `eff-release-${code}`,
  });
  if (!released.ok) throw new Error("release");
  return { db, lot: lot.value, location };
}

describe("efficiency UI stays on existing roast transitions", () => {
  it("draft and local plan do not deduct; over-plan is refused; copy drops facts", () => {
    const { db, lot, location } = seedReleased(8000, "EFF-1");
    const before = rebuildBalanceFromMovements(db, lot.ownerId, lot.id, location.id);
    expect(before.ok && before.value.releasedQty).toBe(8000);

    const listed = listGreenLotsWithBalances(db, lot.ownerId);
    const stock = listed.flatMap((item) =>
      item.balances.map((balance) => ({
        greenBeanLotId: item.id,
        locationId: balance.locationId,
        onHandGrams: balance.onHandGrams,
        releasedQty: balance.releasedQty,
        reservedQty: balance.reservedQty,
      })),
    );
    const refused = planRoastLines(
      [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          plannedGrams: 8001,
        },
      ],
      stock,
    );
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error.code).toBe("INSUFFICIENT_STOCK");

    const draft = createRoastBatchDraft(db, {
      plannedInputGrams: 3000,
      operatorName: "夹具",
      lines: [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          plannedGrams: 3000,
        },
      ],
    });
    expect(draft.ok).toBe(true);
    const afterDraft = rebuildBalanceFromMovements(db, lot.ownerId, lot.id, location.id);
    expect(afterDraft.ok && afterDraft.value.onHandGrams).toBe(8000);

    if (!draft.ok) return;
    const issued = confirmRoastIssue(db, {
      batchId: draft.value.batch.id,
      idempotencyKey: "eff-issue-once",
    });
    expect(issued.ok).toBe(true);
    if (!issued.ok) return;
    const replay = confirmRoastIssue(db, {
      batchId: draft.value.batch.id,
      idempotencyKey: "eff-issue-once",
    });
    expect(replay.ok).toBe(true);
    const afterIssue = rebuildBalanceFromMovements(db, lot.ownerId, lot.id, location.id);
    expect(afterIssue.ok && afterIssue.value.onHandGrams).toBe(5000);

    const started = startRoasting(db, draft.value.batch.id);
    expect(started.ok).toBe(true);
    const weighed = updateRoastWeights(db, {
      batchId: draft.value.batch.id,
      actualInputGrams: 3000,
      dropOutputGrams: 2500,
      outputMeasurePoint: "drop_hot",
      lossReason: "水分散失",
    });
    expect(weighed.ok).toBe(true);
    if (!weighed.ok) return;

    const copied = copySafeRoastDraft({
      batch: weighed.value.batch,
      inputs: weighed.value.inputs,
    });
    expect(copied.ok).toBe(true);
    if (!copied.ok) return;
    expect(copied.value.lines[0]?.plannedGrams).toBe(3000);
    const serialized = JSON.stringify(copied.value.lines);
    expect(serialized).not.toContain("2500");
    expect(copied.value).not.toHaveProperty("issuedGrams");
    expect(copied.value).not.toHaveProperty("dropOutputGrams");
    expect(copied.value.omitted).toEqual(
      expect.arrayContaining(["dropOutputGrams", "events", "issueDocumentId"]),
    );

    const rows = loadRoastListRows(db, lot.ownerId).rows;
    expect(rows[0]?.dropOutputGrams).toBe(2500);
    expect(rows[0]?.lossPercent).toBeCloseTo(16.666, 2);
    expect(rows[0]?.recipeBound).toBe(false);
  });
});

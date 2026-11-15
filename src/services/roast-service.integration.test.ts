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
  releasePendingQuantity,
  reserveReleasedQuantity,
} from "./inventory-service";
import {
  confirmRoastIssue,
  createRoastBatchDraft,
  finishRoastBatch,
  recordRoastEvent,
  returnRoastMaterial,
  startRoasting,
  updateRoastWeights,
} from "./roast-service";

function seedReleasedLot(grams = 20000) {
  const db = openMemoryDatabase();
  const supplier = createSupplier(db, { name: "Horizon Trading" });
  if (!supplier.ok) throw new Error("supplier");
  const profile = createGreenBeanProfile(db, {
    name: "Ethiopia Sidama",
    originCountry: "Ethiopia",
    region: "Sidama",
    processMethod: "水洗",
    variety: "74110",
  });
  if (!profile.ok) throw new Error("profile");
  const lot = createGreenBeanLot(db, {
    profileId: profile.value.id,
    supplierId: supplier.value.id,
    supplierLotCode: "ET-SD-ROAST-01",
    moisturePercent: 11.2,
    moistureMethod: "实测",
  });
  if (!lot.ok) throw new Error("lot");
  const location = getDefaultLocation(db)!;

  const draft = createGoodsReceiptDraft(db, {
    idempotencyKey: `receipt-${grams}`,
    lines: [
      {
        greenBeanLotId: lot.value.id,
        locationId: location.id,
        quantityGrams: grams,
        qualityStatus: "pending",
      },
    ],
  });
  if (!draft.ok) throw new Error("draft");
  const posted = postInventoryDocument(db, {
    documentId: draft.value.document.id,
  });
  if (!posted.ok) throw new Error("post");
  const released = releasePendingQuantity(db, {
    greenBeanLotId: lot.value.id,
    locationId: location.id,
    quantityGrams: grams,
    idempotencyKey: `release-${grams}`,
  });
  if (!released.ok) throw new Error("release");

  return { db, lot: lot.value, location };
}

describe("roast batch + issue/return integration", () => {
  it("draft does not touch stock; confirm issue deducts available", () => {
    const { db, lot, location } = seedReleasedLot(10000);

    const draft = createRoastBatchDraft(db, {
      plannedInputGrams: 5000,
      operatorName: "测试员",
      lines: [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          plannedGrams: 5000,
        },
      ],
    });
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    expect(draft.value.batch.status).toBe("draft");

    const beforeIssue = rebuildBalanceFromMovements(
      db,
      lot.ownerId,
      lot.id,
      location.id,
    );
    expect(beforeIssue.ok).toBe(true);
    if (beforeIssue.ok) {
      expect(beforeIssue.value.onHandGrams).toBe(10000);
      expect(beforeIssue.value.releasedQty).toBe(10000);
    }

    const issued = confirmRoastIssue(db, {
      batchId: draft.value.batch.id,
      idempotencyKey: "issue-once",
    });
    expect(issued.ok).toBe(true);
    if (!issued.ok) return;
    expect(issued.value.batch.status).toBe("ready");
    expect(issued.value.inputs[0]?.issuedGrams).toBe(5000);
    expect(issued.value.netIssuedGrams).toBe(5000);

    const after = rebuildBalanceFromMovements(
      db,
      lot.ownerId,
      lot.id,
      location.id,
    );
    expect(after.ok).toBe(true);
    if (after.ok) {
      expect(after.value.onHandGrams).toBe(5000);
      expect(after.value.releasedQty).toBe(5000);
    }

    const replay = confirmRoastIssue(db, {
      batchId: draft.value.batch.id,
      idempotencyKey: "issue-once",
    });
    expect(replay.ok).toBe(true);
    if (replay.ok) {
      expect(replay.warnings.some((w) => w.includes("幂等"))).toBe(true);
    }

    const issueMoves = listMovements(db).filter(
      (m) => m.movementType === "roast_issue",
    );
    expect(issueMoves).toHaveLength(1);
  });

  it("cannot issue into reserved availability", () => {
    const { db, lot, location } = seedReleasedLot(1000);
    reserveReleasedQuantity(db, {
      greenBeanLotId: lot.id,
      locationId: location.id,
      quantityGrams: 800,
      idempotencyKey: "reserve-800",
    });

    const draft = createRoastBatchDraft(db, {
      plannedInputGrams: 300,
      lines: [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          plannedGrams: 300,
        },
      ],
    });
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;

    const issued = confirmRoastIssue(db, {
      batchId: draft.value.batch.id,
      idempotencyKey: "issue-blocked",
    });
    expect(issued.ok).toBe(false);
    if (!issued.ok) {
      expect(issued.error.code).toBe("INSUFFICIENT_STOCK");
    }
  });

  it("return restores stock and finish creates roasted lot when complete", () => {
    const { db, lot, location } = seedReleasedLot(10000);
    const draft = createRoastBatchDraft(db, {
      plannedInputGrams: 5000,
      lines: [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          plannedGrams: 5000,
        },
      ],
    });
    if (!draft.ok) throw new Error("draft");
    const issued = confirmRoastIssue(db, {
      batchId: draft.value.batch.id,
      idempotencyKey: "full-flow-issue",
    });
    if (!issued.ok) throw new Error("issue");

    const started = startRoasting(db, draft.value.batch.id);
    expect(started.ok).toBe(true);

    const returned = returnRoastMaterial(db, {
      batchId: draft.value.batch.id,
      inputLineId: issued.value.inputs[0]!.id,
      quantityGrams: 200,
      idempotencyKey: "return-200",
    });
    expect(returned.ok).toBe(true);
    if (!returned.ok) return;
    expect(returned.value.netIssuedGrams).toBe(4800);

    // 先记下实际投豆后，再退料不可使 实际+退料 > 已领
    const weightsEarly = updateRoastWeights(db, {
      batchId: draft.value.batch.id,
      actualInputGrams: 4500,
      dropOutputGrams: 0,
      outputMeasurePoint: "drop_hot",
    });
    expect(weightsEarly.ok).toBe(true);
    const overReturn = returnRoastMaterial(db, {
      batchId: draft.value.batch.id,
      inputLineId: issued.value.inputs[0]!.id,
      quantityGrams: 400, // 净领 4800，实际 4500，最多还能退 300
      idempotencyKey: "return-over-actual",
    });
    expect(overReturn.ok).toBe(false);
    if (!overReturn.ok) {
      expect(overReturn.error.message).toMatch(/实际投豆/);
    }

    const bal = rebuildBalanceFromMovements(
      db,
      lot.ownerId,
      lot.id,
      location.id,
    );
    expect(bal.ok).toBe(true);
    if (bal.ok) {
      expect(bal.value.onHandGrams).toBe(5200);
      expect(bal.value.releasedQty).toBe(5200);
    }

    const weights = updateRoastWeights(db, {
      batchId: draft.value.batch.id,
      actualInputGrams: 4800,
      dropOutputGrams: 4100,
      outputMeasurePoint: "drop_hot",
    });
    expect(weights.ok).toBe(true);

    recordRoastEvent(db, {
      batchId: draft.value.batch.id,
      eventType: "charge",
    });
    recordRoastEvent(db, {
      batchId: draft.value.batch.id,
      eventType: "drop",
    });

    const finished = finishRoastBatch(db, draft.value.batch.id);
    expect(finished.ok).toBe(true);
    if (!finished.ok) return;
    expect(finished.value.batch.status).toBe("completed");
    expect(finished.value.roastedLot).not.toBeNull();
    expect(finished.value.roastedLot?.onHandGrams).toBe(4100);
    expect(finished.value.roastedLot?.qualityStatus).toBe("pending");
  });

  it("blocks actual input above net issued", () => {
    const { db, lot, location } = seedReleasedLot(5000);
    const draft = createRoastBatchDraft(db, {
      plannedInputGrams: 5000,
      lines: [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          plannedGrams: 5000,
        },
      ],
    });
    if (!draft.ok) throw new Error("draft");
    confirmRoastIssue(db, {
      batchId: draft.value.batch.id,
      idempotencyKey: "over-input-issue",
    });
    startRoasting(db, draft.value.batch.id);

    const over = updateRoastWeights(db, {
      batchId: draft.value.batch.id,
      actualInputGrams: 5100,
      dropOutputGrams: 4000,
    });
    expect(over.ok).toBe(false);
  });

  it("incomplete finish goes to awaiting_review", () => {
    const { db, lot, location } = seedReleasedLot(5000);
    const draft = createRoastBatchDraft(db, {
      plannedInputGrams: 5000,
      lines: [
        {
          greenBeanLotId: lot.id,
          locationId: location.id,
          plannedGrams: 5000,
        },
      ],
    });
    if (!draft.ok) throw new Error("draft");
    confirmRoastIssue(db, {
      batchId: draft.value.batch.id,
      idempotencyKey: "incomplete-issue",
    });
    startRoasting(db, draft.value.batch.id);

    const finished = finishRoastBatch(db, draft.value.batch.id);
    expect(finished.ok).toBe(true);
    if (!finished.ok) return;
    expect(finished.value.batch.status).toBe("awaiting_review");
    expect(finished.value.completeness.complete).toBe(false);
  });
});

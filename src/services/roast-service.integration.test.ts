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
      lossReason: "测试中途称重",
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
      lossReason: "水分散失",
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
      lossReason: "n/a",
    });
    expect(over.ok).toBe(false);
  });

  it("P1-4: rejects drop above actual and leftover on finish", () => {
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
      idempotencyKey: "mass-issue",
    });
    startRoasting(db, draft.value.batch.id);

    const dropOver = updateRoastWeights(db, {
      batchId: draft.value.batch.id,
      actualInputGrams: 4000,
      dropOutputGrams: 4500,
      lossReason: "x",
    });
    expect(dropOver.ok).toBe(false);

    expect(
      updateRoastWeights(db, {
        batchId: draft.value.batch.id,
        actualInputGrams: 4000,
        dropOutputGrams: 3500,
        lossReason: "水分散失",
      }).ok,
    ).toBe(true);
    recordRoastEvent(db, { batchId: draft.value.batch.id, eventType: "charge" });
    recordRoastEvent(db, { batchId: draft.value.batch.id, eventType: "drop" });

    // 净领料 5000 ≠ 实际 4000 → 须先退料
    const unfinished = finishRoastBatch(db, draft.value.batch.id);
    expect(unfinished.ok).toBe(false);
    if (!unfinished.ok) expect(unfinished.error.code).toBe("CONFLICT");
  });

  it("P0-1: multi-line issue rolls back when second lot lacks stock", () => {
    const first = seedReleasedLot(5000);
    const { db, location } = first;
    const supplier = createSupplier(db, { name: "Second Supplier" });
    if (!supplier.ok) throw new Error("supplier2");
    const profile = createGreenBeanProfile(db, {
      name: "Colombia",
      originCountry: "Colombia",
      region: "Huila",
      processMethod: "水洗",
      variety: "Caturra",
    });
    if (!profile.ok) throw new Error("profile2");
    const lot2 = createGreenBeanLot(db, {
      profileId: profile.value.id,
      supplierId: supplier.value.id,
      supplierLotCode: "CO-HU-02",
      moisturePercent: 10.5,
      moistureMethod: "实测",
    });
    if (!lot2.ok) throw new Error("lot2");
    // lot2 无库存

    const draft = createRoastBatchDraft(db, {
      plannedInputGrams: 6000,
      lines: [
        {
          greenBeanLotId: first.lot.id,
          locationId: location.id,
          plannedGrams: 5000,
        },
        {
          greenBeanLotId: lot2.value.id,
          locationId: location.id,
          plannedGrams: 1000,
        },
      ],
    });
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;

    const issued = confirmRoastIssue(db, {
      batchId: draft.value.batch.id,
      idempotencyKey: "multi-line-partial-fail",
    });
    expect(issued.ok).toBe(false);
    if (!issued.ok) {
      expect(issued.error.code).toBe("INSUFFICIENT_STOCK");
    }

    const batch = db
      .prepare(`SELECT status FROM roast_batches WHERE id = ?`)
      .get(draft.value.batch.id) as { status: string };
    expect(batch.status).toBe("draft");

    const inputs = db
      .prepare(
        `SELECT issued_grams, issue_document_id FROM roast_batch_inputs
         WHERE roast_batch_id = ? ORDER BY line_no`,
      )
      .all(draft.value.batch.id) as Array<{
      issued_grams: number;
      issue_document_id: string | null;
    }>;
    expect(inputs.every((i) => i.issued_grams === 0)).toBe(true);
    expect(inputs.every((i) => i.issue_document_id == null)).toBe(true);

    const issueMoves = listMovements(db).filter(
      (m) => m.movementType === "roast_issue",
    );
    expect(issueMoves).toHaveLength(0);

    const bal = rebuildBalanceFromMovements(
      db,
      first.lot.ownerId,
      first.lot.id,
      location.id,
    );
    expect(bal.ok).toBe(true);
    if (bal.ok) {
      expect(bal.value.onHandGrams).toBe(5000);
      expect(bal.value.releasedQty).toBe(5000);
    }
  });

  it("P0-6: return idempotent replay does not re-add returned_grams", () => {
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
      idempotencyKey: "return-idem-issue",
    });
    if (!issued.ok) throw new Error("issue");
    const lineId = issued.value.inputs[0]!.id;

    const first = returnRoastMaterial(db, {
      batchId: draft.value.batch.id,
      inputLineId: lineId,
      quantityGrams: 500,
      idempotencyKey: "return-same-key",
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.inputs[0]?.returnedGrams).toBe(500);
    expect(first.value.netIssuedGrams).toBe(4500);

    const replay = returnRoastMaterial(db, {
      batchId: draft.value.batch.id,
      inputLineId: lineId,
      quantityGrams: 500,
      idempotencyKey: "return-same-key",
    });
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.warnings.some((w) => w.includes("幂等"))).toBe(true);
    expect(replay.value.inputs[0]?.returnedGrams).toBe(500);
    expect(replay.value.netIssuedGrams).toBe(4500);

    const returnDocs = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM inventory_documents
           WHERE document_type = 'roast_return' AND owner_id = ?`,
        )
        .get(lot.ownerId) as { c: number }
    ).c;
    expect(returnDocs).toBe(1);

    const bal = rebuildBalanceFromMovements(
      db,
      lot.ownerId,
      lot.id,
      location.id,
    );
    expect(bal.ok).toBe(true);
    if (bal.ok) {
      expect(bal.value.onHandGrams).toBe(5500);
      expect(bal.value.releasedQty).toBe(5500);
    }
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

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

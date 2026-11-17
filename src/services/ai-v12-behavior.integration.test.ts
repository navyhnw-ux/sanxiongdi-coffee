import fs from "node:fs";
import path from "node:path";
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
  recordRoastEvent,
  startRoasting,
} from "./roast-service";
import { importCurveFile } from "./curve-service";
import { generateBatchSuggestions } from "./suggestion-service";
import {
  getBatchAnalysisEntityKey,
  listSnapshotsForBatch,
} from "./analysis-snapshot-store";
import {
  archiveExperienceFromExperiment,
  reviewExperiencePromotion,
  submitExperienceForReview,
} from "./experience-service";
import {
  completeExperiment,
  createExperiment,
} from "./experiment-service";
import { calculatePhaseMetrics } from "@/domain/roast-metrics";

function seedLot(db: ReturnType<typeof openMemoryDatabase>, grams = 40000) {
  const supplier = createSupplier(db, { name: "V12 Seed" });
  if (!supplier.ok) throw new Error("supplier");
  const profile = createGreenBeanProfile(db, {
    name: "V12 Profile",
    originCountry: "Ethiopia",
    processMethod: "水洗",
  });
  if (!profile.ok) throw new Error("profile");
  const lot = createGreenBeanLot(db, {
    profileId: profile.value.id,
    supplierId: supplier.value.id,
    supplierLotCode: "V12-01",
  });
  if (!lot.ok) throw new Error("lot");
  const location = getDefaultLocation(db)!;
  const draft = createGoodsReceiptDraft(db, {
    idempotencyKey: `v12-receipt-${grams}`,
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
  postInventoryDocument(db, { documentId: draft.value.document.id });
  releasePendingQuantity(db, {
    greenBeanLotId: lot.value.id,
    locationId: location.id,
    quantityGrams: grams,
    idempotencyKey: `v12-release-${grams}`,
  });
  return { lot: lot.value, location };
}

function makeBatch(
  db: ReturnType<typeof openMemoryDatabase>,
  lotId: string,
  locationId: string,
  grams: number,
  key: string,
) {
  const batch = createRoastBatchDraft(db, {
    plannedInputGrams: grams,
    lines: [{ greenBeanLotId: lotId, locationId, plannedGrams: grams }],
  });
  if (!batch.ok) throw new Error("batch");
  confirmRoastIssue(db, {
    batchId: batch.value.batch.id,
    idempotencyKey: `v12-issue-${key}`,
  });
  startRoasting(db, batch.value.batch.id);
  db.prepare(
    `UPDATE roast_batches SET status = 'awaiting_review', updated_at = ? WHERE id = ?`,
  ).run(new Date().toISOString(), batch.value.batch.id);
  return batch.value.batch;
}

const curveText = () =>
  fs.readFileSync(
    path.join(
      process.cwd(),
      "fixtures/curves/artisan-ethiopia-sidama-demo.tsv",
    ),
    "utf8",
  );

describe("AI V1.2 behavior", () => {
  it("persists snapshot and invalidates after event revision", () => {
    const db = openMemoryDatabase();
    const { lot, location } = seedLot(db);
    const a = makeBatch(db, lot.id, location.id, 5000, "snap-a");
    const b = makeBatch(db, lot.id, location.id, 5100, "snap-b");
    for (const batch of [a, b]) {
      const imported = importCurveFile(db, {
        roastBatchId: batch.id,
        filename: "c.tsv",
        text: curveText(),
        isDemo: false,
      });
      expect(imported.ok).toBe(true);
    }

    const report = generateBatchSuggestions(db, a.id, undefined, {
      persist: true,
    });
    expect(report.ok).toBe(true);
    const snaps = listSnapshotsForBatch(db, a.id);
    expect(snaps.length).toBeGreaterThanOrEqual(1);
    expect(snaps[0]!.stale).toBe(false);

    const ev = recordRoastEvent(db, {
      batchId: a.id,
      eventType: "fcs",
      notes: "manual confirm",
    });
    expect(ev.ok).toBe(true);
    const after = listSnapshotsForBatch(db, a.id);
    expect(after.some((s) => s.stale)).toBe(true);
    expect(after.some((s) => s.staleTriggers.includes("events_revised"))).toBe(
      true,
    );
  });

  it("dedupes peers that share analysis_entity_key (same curve reimport identity)", () => {
    const db = openMemoryDatabase();
    const { lot, location } = seedLot(db, 50000);
    const a = makeBatch(db, lot.id, location.id, 5000, "ent-a");
    const b = makeBatch(db, lot.id, location.id, 5000, "ent-b");
    const c = makeBatch(db, lot.id, location.id, 5200, "ent-c");
    const text = curveText();
    for (const batch of [a, b, c]) {
      expect(
        importCurveFile(db, {
          roastBatchId: batch.id,
          filename: "same.tsv",
          text,
          isDemo: false,
        }).ok,
      ).toBe(true);
    }
    // Force b to share a's entity key (同炉重导场景)
    const keyA = getBatchAnalysisEntityKey(db, a.id);
    expect(keyA).toBeTruthy();
    db.prepare(
      `UPDATE roast_batches SET analysis_entity_key = ? WHERE id = ?`,
    ).run(keyA, b.id);

    const similar = generateBatchSuggestions(db, a.id);
    expect(similar.ok).toBe(true);
    if (!similar.ok) return;
    const ids = similar.value.similarBatches.map((m) => m.batchId);
    expect(ids).not.toContain(b.id);
    expect(ids).toContain(c.id);
  });

  it("wires multi-batch experiment, counterexample, and human experience review", () => {
    const db = openMemoryDatabase();
    const { lot, location } = seedLot(db, 60000);
    const control = makeBatch(db, lot.id, location.id, 5000, "exp-c");
    const treatment = makeBatch(db, lot.id, location.id, 5000, "exp-t");
    const replicate = makeBatch(db, lot.id, location.id, 5000, "exp-r");

    const created = createExperiment(db, {
      code: "EXP-V12-1",
      title: "单变量风量试验",
      hypothesis: "一爆后略增风量可改善干燥感",
      controlRoastBatchId: control.id,
      treatmentRoastBatchId: treatment.id,
      variables: [
        {
          name: "post_fc_airflow",
          controlValue: "3",
          treatmentValue: "4",
          unit: "档",
        },
      ],
      replicateBatchIds: [replicate.id],
      confounders: [{ name: "豆水分差异", notes: "对照略高" }],
      isDemo: false,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.value.batchLinks.length).toBeGreaterThanOrEqual(3);
    expect(created.value.confounders[0]?.name).toContain("水分");

    const done = completeExperiment(db, {
      experimentId: created.value.experiment.id,
      summary: "杯测总分接近，干燥感略改善，不做唯一病因断言",
      outcome: "部分支持",
      counterexamples: [{ summary: "另一炉同改风量但更闷" }],
    });
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(done.value.counterexamples.length).toBe(1);

    const archived = archiveExperienceFromExperiment(db, {
      experimentId: created.value.experiment.id,
    });
    expect(archived.ok).toBe(true);
    if (!archived.ok) return;
    expect(archived.value.status).toBe("archived");
    expect(archived.value.hasCounterExampleCheck).toBe(true);

    const submitted = submitExperienceForReview(db, archived.value.id);
    expect(submitted.ok).toBe(true);

    const approved = reviewExperiencePromotion(db, {
      experienceId: archived.value.id,
      reviewerId: "reviewer-1",
      approve: true,
      reviewNotes: "仅知识归档",
    });
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;
    expect(approved.value.status).toBe("approved_knowledge");
  });

  it("hand-calc phase metrics: DTR denominator is charge→drop total seconds", () => {
    const result = calculatePhaseMetrics([
      { type: "charge", tSeconds: 0, source: "manual" },
      { type: "tp", tSeconds: 60, source: "manual" },
      { type: "yellow", tSeconds: 240, source: "manual" },
      { type: "fcs", tSeconds: 480, source: "manual" },
      { type: "drop", tSeconds: 600, source: "manual" },
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // development 120 / total 600 = 20%
    expect(result.value.developmentRatioPercent).toBeCloseTo(20, 5);
    expect(result.value.dtrPercent).toBeCloseTo(20, 5);
    expect(result.value.dryingSeconds).toBe(240);
  });
});

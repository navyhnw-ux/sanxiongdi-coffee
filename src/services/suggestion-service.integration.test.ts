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
  startRoasting,
} from "./roast-service";
import { importCurveFile } from "./curve-service";
import {
  findSimilarBatches,
  generateBatchSuggestions,
} from "./suggestion-service";
import { SUGGESTION_DISCLAIMER } from "@/domain/suggestion";

function seedLot(db: ReturnType<typeof openMemoryDatabase>, grams = 30000) {
  const supplier = createSupplier(db, { name: "Suggest Seed" });
  if (!supplier.ok) throw new Error("supplier");
  const profile = createGreenBeanProfile(db, {
    name: "Ethiopia Sidama Suggest",
    originCountry: "Ethiopia",
    processMethod: "水洗",
  });
  if (!profile.ok) throw new Error("profile");
  const lot = createGreenBeanLot(db, {
    profileId: profile.value.id,
    supplierId: supplier.value.id,
    supplierLotCode: "SUG-01",
  });
  if (!lot.ok) throw new Error("lot");
  const location = getDefaultLocation(db)!;
  const draft = createGoodsReceiptDraft(db, {
    idempotencyKey: `sug-receipt-${grams}`,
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
    idempotencyKey: `sug-release-${grams}`,
  });
  return { lot: lot.value, location };
}

function makeRoastingBatch(
  db: ReturnType<typeof openMemoryDatabase>,
  lotId: string,
  locationId: string,
  plannedGrams: number,
  key: string,
) {
  const batch = createRoastBatchDraft(db, {
    plannedInputGrams: plannedGrams,
    lines: [
      {
        greenBeanLotId: lotId,
        locationId,
        plannedGrams,
      },
    ],
  });
  if (!batch.ok) throw new Error("batch");
  confirmRoastIssue(db, {
    batchId: batch.value.batch.id,
    idempotencyKey: `sug-issue-${key}`,
  });
  startRoasting(db, batch.value.batch.id);
  return batch.value.batch;
}

function markAwaitingReview(
  db: ReturnType<typeof openMemoryDatabase>,
  batchId: string,
) {
  db.prepare(
    `UPDATE roast_batches SET status = 'awaiting_review', updated_at = ? WHERE id = ?`,
  ).run(new Date().toISOString(), batchId);
}

describe("suggestion service integration", () => {
  it("excludes demo curves from formal history peers", () => {
    const db = openMemoryDatabase();
    const { lot, location } = seedLot(db);
    const curveText = fs.readFileSync(
      path.join(
        process.cwd(),
        "fixtures/curves/artisan-ethiopia-sidama-demo.tsv",
      ),
      "utf8",
    );

    const a = makeRoastingBatch(db, lot.id, location.id, 5000, "demo-a");
    const b = makeRoastingBatch(db, lot.id, location.id, 5100, "demo-b");
    for (const batch of [a, b]) {
      markAwaitingReview(db, batch.id);
      const imported = importCurveFile(db, {
        roastBatchId: batch.id,
        filename: "artisan-ethiopia-sidama-demo.tsv",
        text: curveText,
        isDemo: true,
      });
      expect(imported.ok).toBe(true);
    }

    const similar = findSimilarBatches(db, a.id);
    expect(similar.ok).toBe(true);
    if (!similar.ok) return;
    expect(similar.value.similar.length).toBe(0);

    const report = generateBatchSuggestions(db, a.id, undefined, {
      persist: true,
    });
    expect(report.ok).toBe(true);
    if (!report.ok) return;
    expect(report.value.isDemoContext).toBe(true);
    expect(report.value.evidenceLevel.isProbability).toBe(false);
    expect(report.value.analysisSnapshot.historyCandidates.length).toBe(0);
    expect(report.value.aiExplain.autonomousResearchEnabled).toBe(false);
  });

  it("retrieves same-machine non-demo history and labels suggestions as experimental", () => {
    const db = openMemoryDatabase();
    const { lot, location } = seedLot(db, 40000);
    const curveText = fs.readFileSync(
      path.join(
        process.cwd(),
        "fixtures/curves/artisan-ethiopia-sidama-demo.tsv",
      ),
      "utf8",
    );

    const a = makeRoastingBatch(db, lot.id, location.id, 5000, "a");
    const b = makeRoastingBatch(db, lot.id, location.id, 5100, "b");
    const c = makeRoastingBatch(db, lot.id, location.id, 4900, "c");

    for (const batch of [a, b, c]) {
      markAwaitingReview(db, batch.id);
      const imported = importCurveFile(db, {
        roastBatchId: batch.id,
        filename: "artisan-ethiopia-sidama.tsv",
        text: curveText,
        isDemo: false,
      });
      expect(imported.ok).toBe(true);
    }

    const similar = findSimilarBatches(db, a.id);
    expect(similar.ok).toBe(true);
    if (!similar.ok) return;
    expect(similar.value.similar.length).toBeGreaterThanOrEqual(1);
    expect(
      similar.value.similar.every(
        (m) => m.machineId === similar.value.subject.machineId,
      ),
    ).toBe(true);
    expect(similar.value.similar.every((m) => !m.isDemo)).toBe(true);

    const report = generateBatchSuggestions(db, a.id, undefined, {
      persist: true,
    });
    expect(report.ok).toBe(true);
    if (!report.ok) return;
    expect(report.value.disclaimer).toBe(SUGGESTION_DISCLAIMER);
    expect(report.value.autoApplyForbidden).toBe(true);
    expect(report.value.recommendations.length).toBeGreaterThan(0);
    expect(
      report.value.recommendations.every((r) => r.userConfirmationRequired),
    ).toBe(true);
    expect(report.value.recommendations.some((r) => r.level === "L4")).toBe(
      false,
    );
    expect(report.value.evidenceLevel.isProbability).toBe(false);
    expect(report.value.analysisSnapshot.schemaVersion).toBeTruthy();
    expect(report.value.isDemoContext).toBe(false);

    const stored = db
      .prepare(
        `SELECT COUNT(*) AS c FROM suggestion_runs WHERE roast_batch_id = ?`,
      )
      .get(a.id) as { c: number };
    expect(Number(stored.c)).toBe(1);
  });
});

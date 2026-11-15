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
import { getLatestCurveRun, importCurveFile } from "./curve-service";

function seedRoastingBatch() {
  const db = openMemoryDatabase();
  const supplier = createSupplier(db, { name: "Curve Seed" });
  if (!supplier.ok) throw new Error("supplier");
  const profile = createGreenBeanProfile(db, {
    name: "Ethiopia Sidama",
    originCountry: "Ethiopia",
    processMethod: "水洗",
  });
  if (!profile.ok) throw new Error("profile");
  const lot = createGreenBeanLot(db, {
    profileId: profile.value.id,
    supplierId: supplier.value.id,
    supplierLotCode: "CURVE-01",
  });
  if (!lot.ok) throw new Error("lot");
  const location = getDefaultLocation(db)!;
  const draft = createGoodsReceiptDraft(db, {
    idempotencyKey: "curve-receipt",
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
    idempotencyKey: "curve-release",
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
    idempotencyKey: "curve-issue",
  });
  startRoasting(db, batch.value.batch.id);
  return { db, batchId: batch.value.batch.id };
}

describe("curve import integration", () => {
  it("stores raw file unchanged and produces analysis run", () => {
    const { db, batchId } = seedRoastingBatch();
    const text = fs.readFileSync(
      path.join(process.cwd(), "fixtures/curves/artisan-ethiopia-sidama-demo.tsv"),
      "utf8",
    );
    const imported = importCurveFile(db, {
      roastBatchId: batchId,
      filename: "artisan-ethiopia-sidama-demo.tsv",
      text,
      isDemo: true,
    });
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    expect(imported.value.file.isDemo).toBe(true);
    expect(imported.value.file.sha256.length).toBe(64);
    expect(imported.value.run.samples.length).toBeGreaterThan(500);
    expect(imported.value.run.rorPoints.some((p) => p.quality === "valid")).toBe(
      true,
    );
    expect(imported.value.run.qualityReport.algorithmVersion).toContain(
      "curve-validation",
    );

    const latest = getLatestCurveRun(db, batchId);
    expect(latest?.id).toBe(imported.value.run.id);
    expect(latest?.phaseMetrics?.totalSeconds).toBe(642);
  });
});

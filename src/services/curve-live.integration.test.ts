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
import {
  appendLiveCurveSamples,
  importCropsterCurveFile,
  startLiveCurveRecording,
} from "./curve-service";
import {
  createHbSimulator,
  simulatorBootstrapUnits,
  simulatorCharge,
  simulatorPollReading,
} from "@/domain/hb-tc4-simulator";
import { hbReadingToSample } from "@/domain/hb-tc4";

function seedBatch() {
  const db = openMemoryDatabase();
  const supplier = createSupplier(db, { name: "HB Live" });
  if (!supplier.ok) throw new Error("supplier");
  const profile = createGreenBeanProfile(db, {
    name: "Live Demo",
    originCountry: "Ethiopia",
    processMethod: "水洗",
  });
  if (!profile.ok) throw new Error("profile");
  const lot = createGreenBeanLot(db, {
    profileId: profile.value.id,
    supplierId: supplier.value.id,
    supplierLotCode: "HB-LIVE-1",
  });
  if (!lot.ok) throw new Error("lot");
  const location = getDefaultLocation(db)!;
  const draft = createGoodsReceiptDraft(db, {
    idempotencyKey: "hb-live-receipt",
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
    idempotencyKey: "hb-live-release",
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
    idempotencyKey: "hb-live-issue",
  });
  startRoasting(db, batch.value.batch.id);
  return { db, batchId: batch.value.batch.id };
}

describe("curve live + cropster integration", () => {
  it("records simulator samples into curve run and finalizes", () => {
    const { db, batchId } = seedBatch();
    const started = startLiveCurveRecording(db, {
      roastBatchId: batchId,
      source: "hb-tc4-simulator",
      variant: "model_s",
      isDemo: true,
    });
    if (!started.ok) {
      throw new Error(`${started.error.code}: ${started.error.message}`);
    }
    expect(started.value.file.isDemo).toBe(true);
    expect(started.value.run.status).toBe("recording");

    let sim = createHbSimulator("model_s");
    const boot = simulatorBootstrapUnits(sim, "C");
    expect(boot.ok).toBe(true);
    if (!boot.ok) return;
    sim = simulatorCharge(boot.value);

    const samples = [];
    for (let i = 0; i < 20; i += 1) {
      const polled = simulatorPollReading(sim);
      expect(polled.ok).toBe(true);
      if (!polled.ok) return;
      sim = polled.value.state;
      samples.push(
        hbReadingToSample(polled.value.reading, i * 2, i + 1),
      );
    }

    const appended = appendLiveCurveSamples(db, {
      runId: started.value.run.id,
      samples,
      events: [{ type: "charge", tSeconds: 0, source: "manual" }],
    });
    expect(appended.ok).toBe(true);

    const finalized = appendLiveCurveSamples(db, {
      runId: started.value.run.id,
      samples: [],
      events: [{ type: "drop", tSeconds: 8, source: "manual" }],
      finalize: true,
    });
    expect(finalized.ok).toBe(true);
    if (!finalized.ok) return;
    expect(finalized.value.status).toBe("ready");
    expect(finalized.value.rorPoints.some((p) => p.valueCPerMin != null)).toBe(
      true,
    );
  });

  it("imports cropster demo xls", () => {
    const { db, batchId } = seedBatch();
    const bytes = fs.readFileSync(
      path.join(process.cwd(), "fixtures/curves/cropster-demo-roast.xls"),
    );
    const imported = importCropsterCurveFile(db, {
      roastBatchId: batchId,
      filename: "cropster-demo-roast.xls",
      bytes,
      isDemo: true,
    });
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.value.run.samples.length).toBeGreaterThan(50);
    expect(imported.value.file.isDemo).toBe(true);
  });
});

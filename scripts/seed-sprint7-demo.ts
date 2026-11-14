/**
 * 一次性演示种子：同机多批次 + 演示曲线，供建议引擎页面验收。
 * 运行：npx vite-node -c vitest.config.ts scripts/seed-sprint7-demo.ts
 */
import fs from "node:fs";
import path from "node:path";
import { openDatabase } from "@/db/client";
import {
  createGreenBeanLot,
  createGreenBeanProfile,
  createSupplier,
  getDefaultLocation,
} from "@/services/catalog-service";
import {
  createGoodsReceiptDraft,
  postInventoryDocument,
  releasePendingQuantity,
} from "@/services/inventory-service";
import {
  confirmRoastIssue,
  createRoastBatchDraft,
  startRoasting,
} from "@/services/roast-service";
import { importCurveFile } from "@/services/curve-service";

const db = openDatabase(path.join(process.cwd(), ".data", "sprint1.sqlite"));
const supplier = createSupplier(db, { name: "Sprint7 Demo Supplier" });
if (!supplier.ok) throw new Error(supplier.error.message);
const profile = createGreenBeanProfile(db, {
  name: "Ethiopia Sidama · 建议试验演示",
  originCountry: "Ethiopia",
  processMethod: "水洗",
});
if (!profile.ok) throw new Error(profile.error.message);
const lot = createGreenBeanLot(db, {
  profileId: profile.value.id,
  supplierId: supplier.value.id,
  supplierLotCode: `SUG-DEMO-${Date.now()}`,
});
if (!lot.ok) throw new Error(lot.error.message);
const location = getDefaultLocation(db)!;
const draft = createGoodsReceiptDraft(db, {
  idempotencyKey: `sprint7-demo-receipt-${Date.now()}`,
  lines: [
    {
      greenBeanLotId: lot.value.id,
      locationId: location.id,
      quantityGrams: 25000,
      qualityStatus: "pending",
    },
  ],
});
if (!draft.ok) throw new Error(draft.error.message);
postInventoryDocument(db, { documentId: draft.value.document.id });
releasePendingQuantity(db, {
  greenBeanLotId: lot.value.id,
  locationId: location.id,
  quantityGrams: 25000,
  idempotencyKey: `sprint7-demo-release-${Date.now()}`,
});

const curveText = fs.readFileSync(
  path.join(process.cwd(), "fixtures/curves/artisan-ethiopia-sidama-demo.tsv"),
  "utf8",
);

const seeded: string[] = [];
for (const grams of [5000, 5050, 4950]) {
  const batch = createRoastBatchDraft(db, {
    plannedInputGrams: grams,
    operatorName: "演示烘焙师",
    targetNotes: "建议引擎试验 · 演示数据",
    lines: [
      {
        greenBeanLotId: lot.value.id,
        locationId: location.id,
        plannedGrams: grams,
      },
    ],
  });
  if (!batch.ok) throw new Error(batch.error.message);
  const issue = confirmRoastIssue(db, {
    batchId: batch.value.batch.id,
    idempotencyKey: `sprint7-issue-${batch.value.batch.id}`,
  });
  if (!issue.ok) throw new Error(issue.error.message);
  startRoasting(db, batch.value.batch.id);
  const imported = importCurveFile(db, {
    roastBatchId: batch.value.batch.id,
    filename: "artisan-ethiopia-sidama-demo.tsv",
    text: curveText,
    isDemo: true,
  });
  if (!imported.ok) throw new Error(imported.error.message);
  seeded.push(`${batch.value.batch.batchCode} (${batch.value.batch.id})`);
}
console.log("seeded demo batches:\n" + seeded.join("\n"));

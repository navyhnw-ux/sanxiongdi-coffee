/**
 * 隔离夹具：只写入调用方给出的 SQLite 文件，供界面验收。
 * 不是云端数据。曲线文件标记 isDemo。
 * 运行：SQLITE_PATH=/tmp/ui-efficiency-fixture.sqlite npx vite-node -c vitest.config.ts scripts/seed-ui-efficiency-fixture.ts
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
import { importCurveFile } from "@/services/curve-service";
import {
  confirmRoastIssue,
  createRoastBatchDraft,
  finishRoastBatch,
  recordRoastEvent,
  startRoasting,
  updateRoastWeights,
} from "@/services/roast-service";

const sqlitePath =
  process.env.SQLITE_PATH ?? "/tmp/ui-efficiency-fixture.sqlite";
fs.rmSync(sqlitePath, { force: true });
fs.rmSync(`${sqlitePath}-wal`, { force: true });
fs.rmSync(`${sqlitePath}-shm`, { force: true });

const db = openDatabase(sqlitePath);
const supplier = createSupplier(db, { name: "隔离夹具供应商" });
if (!supplier.ok) throw new Error(supplier.error.message);
const profile = createGreenBeanProfile(db, {
  name: "夹具西达摩",
  originCountry: "ET",
  processMethod: "水洗",
});
if (!profile.ok) throw new Error(profile.error.message);
const lot = createGreenBeanLot(db, {
  profileId: profile.value.id,
  supplierId: supplier.value.id,
  supplierLotCode: "FIXTURE-LOT",
});
if (!lot.ok) throw new Error(lot.error.message);
const location = getDefaultLocation(db);
if (!location) throw new Error("no location");
const lotId = lot.value.id;
const locationId = location.id;

const receipt = createGoodsReceiptDraft(db, {
  idempotencyKey: "ui-eff-receipt",
  notes: "隔离夹具入库",
  lines: [
    {
      greenBeanLotId: lotId,
      locationId,
      quantityGrams: 20000,
      qualityStatus: "pending",
    },
  ],
});
if (!receipt.ok) throw new Error(receipt.error.message);
const posted = postInventoryDocument(db, {
  documentId: receipt.value.document.id,
});
if (!posted.ok) throw new Error(posted.error.message);
const released = releasePendingQuantity(db, {
  greenBeanLotId: lotId,
  locationId,
  quantityGrams: 20000,
  idempotencyKey: "ui-eff-release",
});
if (!released.ok) throw new Error(released.error.message);

const unposted = createGoodsReceiptDraft(db, {
  idempotencyKey: "ui-eff-receipt-draft",
  notes: "隔离夹具未过账草稿",
  lines: [
    {
      greenBeanLotId: lotId,
      locationId,
      quantityGrams: 1000,
      qualityStatus: "pending",
    },
  ],
});
if (!unposted.ok) throw new Error(unposted.error.message);

function line(grams: number) {
  return {
    plannedInputGrams: grams,
    operatorName: "夹具烘豆师",
    targetNotes: "隔离夹具，不是云端库存",
    lines: [
      {
        greenBeanLotId: lotId,
        locationId,
        plannedGrams: grams,
      },
    ],
  };
}

const draft = createRoastBatchDraft(db, line(2000));
if (!draft.ok) throw new Error(draft.error.message);

const active = createRoastBatchDraft(db, line(5000));
if (!active.ok) throw new Error(active.error.message);
const issued = confirmRoastIssue(db, {
  batchId: active.value.batch.id,
  idempotencyKey: "ui-eff-issue-active",
});
if (!issued.ok) throw new Error(issued.error.message);
const started = startRoasting(db, active.value.batch.id);
if (!started.ok) throw new Error(started.error.message);
const yellow = recordRoastEvent(db, {
  batchId: active.value.batch.id,
  eventType: "yellow",
});
if (!yellow.ok) throw new Error(yellow.error.message);
const curveText = fs.readFileSync(
  path.join(process.cwd(), "fixtures/curves/artisan-ethiopia-sidama-demo.tsv"),
  "utf8",
);
const imported = importCurveFile(db, {
  roastBatchId: active.value.batch.id,
  filename: "artisan-ethiopia-sidama-demo.tsv",
  text: curveText,
  isDemo: true,
});
if (!imported.ok) throw new Error(imported.error.message);

const review = createRoastBatchDraft(db, line(4000));
if (!review.ok) throw new Error(review.error.message);
const reviewIssue = confirmRoastIssue(db, {
  batchId: review.value.batch.id,
  idempotencyKey: "ui-eff-issue-review",
});
if (!reviewIssue.ok) throw new Error(reviewIssue.error.message);
const reviewStart = startRoasting(db, review.value.batch.id);
if (!reviewStart.ok) throw new Error(reviewStart.error.message);
const ended = finishRoastBatch(db, review.value.batch.id);
if (!ended.ok) throw new Error(ended.error.message);

const weighed = updateRoastWeights(db, {
  batchId: active.value.batch.id,
  actualInputGrams: 5000,
  dropOutputGrams: 4300,
  outputMeasurePoint: "drop_hot",
  lossReason: "水分散失",
});
if (!weighed.ok) throw new Error(weighed.error.message);

console.log(
  JSON.stringify({
    sqlitePath,
    draft: draft.value.batch.batchCode,
    active: active.value.batch.id,
    review: ended.value.batch.status,
  }),
);

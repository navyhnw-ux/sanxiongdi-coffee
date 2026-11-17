/**
 * 验收夹具：两个已放行生豆，没有烘焙批次。
 * SQLITE_PATH=/tmp/ui-accept.sqlite npx vite-node -c vitest.config.ts scripts/seed-ui-accept-two-lots.ts
 */
import fs from "node:fs";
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

const sqlitePath = process.env.SQLITE_PATH ?? "/tmp/ui-accept.sqlite";
fs.rmSync(sqlitePath, { force: true });
fs.rmSync(`${sqlitePath}-wal`, { force: true });
fs.rmSync(`${sqlitePath}-shm`, { force: true });

const db = openDatabase(sqlitePath);
const location = getDefaultLocation(db);
if (!location) throw new Error("no location");
const locationId = location.id;

function addLot(code: string, name: string, grams: number) {
  const supplier = createSupplier(db, { name: `${name}供应商` });
  if (!supplier.ok) throw new Error(supplier.error.message);
  const profile = createGreenBeanProfile(db, {
    name,
    originCountry: "ET",
    processMethod: "水洗",
  });
  if (!profile.ok) throw new Error(profile.error.message);
  const lot = createGreenBeanLot(db, {
    profileId: profile.value.id,
    supplierId: supplier.value.id,
    supplierLotCode: code,
  });
  if (!lot.ok) throw new Error(lot.error.message);
  const draft = createGoodsReceiptDraft(db, {
    idempotencyKey: `accept-receipt-${code}`,
    lines: [
      {
        greenBeanLotId: lot.value.id,
        locationId,
        quantityGrams: grams,
        qualityStatus: "pending",
      },
    ],
  });
  if (!draft.ok) throw new Error(draft.error.message);
  const posted = postInventoryDocument(db, { documentId: draft.value.document.id });
  if (!posted.ok) throw new Error(posted.error.message);
  const released = releasePendingQuantity(db, {
    greenBeanLotId: lot.value.id,
    locationId,
    quantityGrams: grams,
    idempotencyKey: `accept-release-${code}`,
  });
  if (!released.ok) throw new Error(released.error.message);
}

addLot("LOT-A", "甲豆", 10000);
addLot("LOT-B", "乙豆", 8000);
console.log(JSON.stringify({ sqlitePath, location: location.id }));

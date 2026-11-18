import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDatabase } from "@/db/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  createGreenBeanLot,
  createGreenBeanProfile,
  createSupplier,
  getDefaultLocation,
} from "@/services/catalog-service";
import {
  createGoodsReceiptDraft,
  postInventoryDocument,
  rebuildBalanceFromMovements,
  releasePendingQuantity,
} from "@/services/inventory-service";
import {
  createRoastBatchDraft,
  getRoastBatchDetail,
} from "@/services/roast-service";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "roast-http-"));
const sqlitePath = path.join(dir, "guard.sqlite");
process.env.SQLITE_PATH = sqlitePath;

type IssuePost = (
  request: Request,
  context: { params: Promise<{ id: string }> },
) => Promise<Response>;
type CancelPost = IssuePost;

let issuePost: IssuePost;
let cancelPost: CancelPost;
let multiId = "";
let singleId = "";
let draftId = "";
let ownerId = "";
let lotA = "";
let lotB = "";
let locationId = "";

function onHand(lotId: string) {
  const db = openDatabase(sqlitePath);
  const balance = rebuildBalanceFromMovements(db, ownerId, lotId, locationId);
  db.close();
  if (!balance.ok) throw new Error(balance.error.message);
  return balance.value.onHandGrams;
}

beforeAll(async () => {
  expect(isSupabaseConfigured()).toBe(false);
  const db = openDatabase(sqlitePath);
  const location = getDefaultLocation(db);
  if (!location) throw new Error("location");
  locationId = location.id;

  function add(code: string, grams: number) {
    const supplier = createSupplier(db, { name: code });
    if (!supplier.ok) throw new Error(supplier.error.message);
    const profile = createGreenBeanProfile(db, {
      name: code,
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
    const receipt = createGoodsReceiptDraft(db, {
      idempotencyKey: `http-receipt-${code}`,
      lines: [
        {
          greenBeanLotId: lot.value.id,
          locationId,
          quantityGrams: grams,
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
      greenBeanLotId: lot.value.id,
      locationId,
      quantityGrams: grams,
      idempotencyKey: `http-release-${code}`,
    });
    if (!released.ok) throw new Error(released.error.message);
    ownerId = lot.value.ownerId;
    return lot.value.id;
  }

  lotA = add("HTTP-A", 10000);
  lotB = add("HTTP-B", 10000);
  const multi = createRoastBatchDraft(db, {
    plannedInputGrams: 5000,
    lines: [
      { greenBeanLotId: lotA, locationId, plannedGrams: 2000 },
      { greenBeanLotId: lotB, locationId, plannedGrams: 3000 },
    ],
  });
  if (!multi.ok) throw new Error(multi.error.message);
  multiId = multi.value.batch.id;
  const single = createRoastBatchDraft(db, {
    plannedInputGrams: 1000,
    lines: [{ greenBeanLotId: lotA, locationId, plannedGrams: 1000 }],
  });
  if (!single.ok) throw new Error(single.error.message);
  singleId = single.value.batch.id;
  const draft = createRoastBatchDraft(db, {
    plannedInputGrams: 500,
    lines: [{ greenBeanLotId: lotB, locationId, plannedGrams: 500 }],
  });
  if (!draft.ok) throw new Error(draft.error.message);
  draftId = draft.value.batch.id;
  db.close();

  (globalThis as { __sanxiongdiDb?: unknown }).__sanxiongdiDb = undefined;
  issuePost = (await import("./[id]/issue/route")).POST;
  cancelPost = (await import("./[id]/cancel/route")).POST;
});

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

function post(id: string, body: unknown) {
  return new Request("http://fixture.local/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("issue HTTP guard", () => {
  it("rejects a real multi-line batch with 409 before the issue service runs", async () => {
    const response = await issuePost(post(multiId, { idempotencyKey: "multi-http" }), {
      params: Promise.resolve({ id: multiId }),
    });
    const json = await response.json();
    expect(response.status).toBe(409);
    expect(json.ok).toBe(false);
    expect(onHand(lotA)).toBe(10000);
    expect(onHand(lotB)).toBe(10000);
    const db = openDatabase(sqlitePath);
    const detail = getRoastBatchDetail(db, multiId, ownerId);
    db.close();
    expect(detail.ok && detail.value.batch.status).toBe("draft");
    expect(detail.ok && detail.value.inputs.every((line) => line.issuedGrams === 0)).toBe(
      true,
    );
  });

  it("still issues a single line through the existing service", async () => {
    const response = await issuePost(post(singleId, { idempotencyKey: "single-http" }), {
      params: Promise.resolve({ id: singleId }),
    });
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.value.batch.status).toBe("ready");
    expect(onHand(lotA)).toBe(9000);
    expect(onHand(lotB)).toBe(10000);
  });
});

describe("cancel HTTP fail closed", () => {
  it("does not cancel a real draft when the caller claims to be owner or viewer", async () => {
    for (const role of ["owner", "viewer"]) {
      const response = await cancelPost(
        post(draftId, { role, reason: "自称可写" }),
        { params: Promise.resolve({ id: draftId }) },
      );
      const json = await response.json();
      expect(response.status).toBe(403);
      expect(json.ok).toBe(false);
      expect(String(json.error.message)).toContain("可信");
    }
    const db = openDatabase(sqlitePath);
    const detail = getRoastBatchDetail(db, draftId, ownerId);
    db.close();
    expect(detail.ok && detail.value.batch.status).toBe("draft");
    expect(detail.ok && detail.value.batch.cancelReason).toBeNull();
  });
});

describe("weights HTTP forwards loss reason (r8.2 P1-4 gate)", () => {
  it("refuses loss without reason, then saves once the reason is sent", async () => {
    const weightsPost = (await import("./[id]/weights/route")).POST as IssuePost;
    const missing = await weightsPost(
      post(singleId, { actualInputGrams: 1000, dropOutputGrams: 850 }),
      { params: Promise.resolve({ id: singleId }) },
    );
    const missingJson = await missing.json();
    expect(missingJson.ok).toBe(false);
    expect(String(missingJson.error.message)).toContain("损耗原因");

    const saved = await weightsPost(
      post(singleId, {
        actualInputGrams: 1000,
        dropOutputGrams: 850,
        outputMeasurePoint: "drop_hot",
        lossReason: "水分散失",
      }),
      { params: Promise.resolve({ id: singleId }) },
    );
    const savedJson = await saved.json();
    expect(saved.status).toBe(200);
    expect(savedJson.ok).toBe(true);
    expect(savedJson.value.batch.lossGrams).toBe(150);
    expect(savedJson.value.batch.lossReason).toBe("水分散失");
  });
});

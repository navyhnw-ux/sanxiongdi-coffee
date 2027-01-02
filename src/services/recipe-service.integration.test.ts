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
  createRecipeWithVersion,
  ensureDemoRecipeCatalog,
  publishRecipeVersion,
  replaceDraftIngredients,
} from "./recipe-service";
import {
  createPreRoastBlendPlan,
  runPackagingProduction,
  resolveRoastedLotUnitCostPerGramMinor,
  runPostRoastBlend,
} from "./production-service";

function seedRoastedLot(db = openMemoryDatabase(), suffix = "A") {
  const supplier = createSupplier(db, { name: `Rcp Seed ${suffix}` });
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
    supplierLotCode: `RCP-${suffix}`,
  });
  if (!lot.ok) throw new Error("lot");
  const location = getDefaultLocation(db)!;
  const draft = createGoodsReceiptDraft(db, {
    idempotencyKey: `rcp-receipt-${suffix}`,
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
    idempotencyKey: `rcp-release-${suffix}`,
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
    idempotencyKey: `rcp-issue-${suffix}`,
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
  db.prepare(
    `UPDATE roasted_lots SET quality_status = 'released', updated_at = ? WHERE id = ?`,
  ).run(new Date().toISOString(), finished.value.roastedLot!.id);
  return {
    db,
    greenLotId: lot.value.id,
    roastedLotId: finished.value.roastedLot!.id,
  };
}

describe("recipe + packaging integration", () => {
  it("publishes version, blocks mutation after production ref, blends and packs", () => {
    const a = seedRoastedLot();
    const b = seedRoastedLot(a.db, "B");

    const recipe = createRecipeWithVersion(a.db, {
      productCode: "PRD-T",
      productName: "测试拼配",
      recipeCode: "RCP-T",
      recipeName: "测试烘焙后拼配",
      productionMode: "post_roast_blend",
      baseWeightGrams: 1000,
      ingredients: [
        {
          displayName: "A",
          ingredientKind: "roasted_lot",
          targetRatioBps: 6000,
        },
        {
          displayName: "B",
          ingredientKind: "roasted_lot",
          targetRatioBps: 4000,
        },
      ],
    });
    expect(recipe.ok).toBe(true);
    if (!recipe.ok) return;
    const versionId = recipe.value.versions[0]!.id;
    expect(publishRecipeVersion(a.db, versionId).ok).toBe(true);

    const blend = runPostRoastBlend(a.db, {
      recipeVersionId: versionId,
      title: "测试拼配运行",
      targetInputGrams: 1000,
      lots: [
        { roastedLotId: a.roastedLotId, unitCostPerGramMinor: 10 },
        { roastedLotId: b.roastedLotId, unitCostPerGramMinor: 20 },
      ],
      idempotencyKey: "blend-1",
    });
    expect(blend.ok).toBe(true);
    if (!blend.ok) return;
    expect(blend.value.run.status).toBe("completed");
    expect(blend.value.run.totalCostMinor).toBe(14000);
    expect(blend.value.outputs[0]?.roastedLotId).toBeTruthy();

    const blocked = replaceDraftIngredients(a.db, versionId, [
      {
        displayName: "A",
        ingredientKind: "roasted_lot",
        targetRatioBps: 5000,
      },
      {
        displayName: "B",
        ingredientKind: "roasted_lot",
        targetRatioBps: 5000,
      },
    ]);
    expect(blocked.ok).toBe(false);

    const demo = ensureDemoRecipeCatalog(a.db);
    expect(demo.recipe.isDemo).toBe(true);
    const packRecipe = a.db
      .prepare(`SELECT id FROM recipes WHERE code = 'RCP-DEMO-PACK'`)
      .get() as { id: string };
    const packVersion = a.db
      .prepare(
        `SELECT id FROM recipe_versions WHERE recipe_id = ? AND status = 'published'`,
      )
      .get(packRecipe.id) as { id: string };
    const bom = a.db
      .prepare(`SELECT id FROM packaging_boms WHERE recipe_version_id = ?`)
      .get(packVersion.id) as { id: string };

    const blendedLotId = blend.value.outputs[0]!.roastedLotId!;
    // 拼配产出默认为 pending；包装前须放行（P0-4）
    a.db
      .prepare(
        `UPDATE roasted_lots SET quality_status = 'released', updated_at = ? WHERE id = ?`,
      )
      .run(new Date().toISOString(), blendedLotId);
    // 4×227g = 908g < 拼配产出 1000g
    const pack = runPackagingProduction(a.db, {
      packagingBomId: bom.id,
      roastedLotId: blendedLotId,
      title: "包装 4 袋",
      targetBags: 4,
      goodBags: 4,
      roastedUnitCostPerGramMinor: 14,
      idempotencyKey: "pack-1",
      isDemo: true,
    });
    expect(pack.ok).toBe(true);
    if (!pack.ok) {
      throw new Error(pack.error.message);
    }
    expect(pack.value.run.actualGoodBags).toBe(4);
    expect(pack.value.outputs[0]?.finishedLotId).toBeTruthy();
    expect(pack.value.costEntries.length).toBeGreaterThanOrEqual(2);
  });

  it("creates pre-roast blend plan without deducting green stock here", () => {
    const a = seedRoastedLot();
    const greenB = createGreenBeanLot(a.db, {
      profileId: (
        a.db
          .prepare(`SELECT profile_id FROM green_bean_lots WHERE id = ?`)
          .get(a.greenLotId) as { profile_id: string }
      ).profile_id,
      supplierId: (
        a.db
          .prepare(`SELECT supplier_id FROM green_bean_lots WHERE id = ?`)
          .get(a.greenLotId) as { supplier_id: string }
      ).supplier_id,
      supplierLotCode: "RCP-PRE-B",
    });
    expect(greenB.ok).toBe(true);
    if (!greenB.ok) return;

    const recipe = createRecipeWithVersion(a.db, {
      productCode: "PRD-PRE",
      productName: "烘焙前拼配测试",
      recipeCode: "RCP-PRE",
      recipeName: "烘焙前拼配",
      productionMode: "pre_roast_blend",
      baseWeightGrams: 5000,
      ingredients: [
        {
          displayName: "生豆 A",
          ingredientKind: "green_lot",
          targetRatioBps: 7000,
        },
        {
          displayName: "生豆 B",
          ingredientKind: "green_lot",
          targetRatioBps: 3000,
        },
      ],
    });
    expect(recipe.ok).toBe(true);
    if (!recipe.ok) return;
    publishRecipeVersion(a.db, recipe.value.versions[0]!.id);

    const plan = createPreRoastBlendPlan(a.db, {
      recipeVersionId: recipe.value.versions[0]!.id,
      title: "前拼配计划",
      targetInputGrams: 5000,
      lots: [
        { greenBeanLotId: a.greenLotId, unitCostPerGramMinor: 5 },
        { greenBeanLotId: greenB.value.id, unitCostPerGramMinor: 6 },
      ],
      idempotencyKey: "pre-1",
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.value.run.runType).toBe("blend_pre");
    expect(plan.value.inputs).toHaveLength(2);
    expect(
      plan.value.inputs.reduce((s, i) => s + (i.quantityGrams ?? 0), 0),
    ).toBe(5000);
  });
});

it("同一批次跨仓领料按仓位计算成本，缺行、重复行或币种不明时停止推算", () => {
  const { db, roastedLotId } = seedRoastedLot();
  const lot = db.prepare("SELECT * FROM roasted_lots WHERE id=?").get(roastedLotId) as Record<string, unknown>;
  const cost = () => resolveRoastedLotUnitCostPerGramMinor(db, lot, String(lot.owner_id));
  const doc = (db.prepare("SELECT issue_document_id AS id FROM roast_batch_inputs WHERE roast_batch_id=?")
    .get(String(lot.roast_batch_id)) as { id: string }).id;
  db.prepare("UPDATE inventory_document_lines SET unit_cost_per_gram_minor=3 WHERE document_id=?").run(doc);
  expect(cost()).toBe(4); // 5000 × 3 / 4200
  db.prepare("INSERT INTO locations(id,owner_id,code,name,created_at) VALUES ('upstairs',?,'2F','二楼',?)")
    .run(String(lot.owner_id), new Date().toISOString());
  db.prepare(`INSERT INTO inventory_document_lines
    SELECT 'extra',document_id,2,green_bean_lot_id,'upstairs',1000,quality_status,9,'CNY'
    FROM inventory_document_lines WHERE document_id=?`).run(doc);
  expect(cost()).toBe(4);
  db.prepare("UPDATE inventory_document_lines SET currency_code='USD' WHERE document_id=? AND line_no=1").run(doc);
  expect(cost()).toBeNull();
  db.prepare("UPDATE inventory_document_lines SET currency_code='CNY',location_id='upstairs' WHERE document_id=?").run(doc);
  expect(cost()).toBeNull();
  db.prepare("UPDATE roast_batch_inputs SET location_id='upstairs' WHERE issue_document_id=?").run(doc);
  expect(cost()).toBeNull();
});

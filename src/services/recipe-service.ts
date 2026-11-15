import type { DatabaseSync } from "node:sqlite";
import {
  assertRecipeVersionMutable,
  type IngredientKind,
  type ProductionMode,
  type RecipeVersionStatus,
  validateRatioSum,
} from "@/domain/recipe";
import { err, ok, type Result } from "@/domain/result";
import { withTransaction, type DbHandle } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";

export type Product = {
  id: string;
  code: string;
  name: string;
  flavorDirection: string | null;
  isDemo: boolean;
};

export type Sku = {
  id: string;
  productId: string;
  code: string;
  name: string;
  netWeightGrams: number;
  unitLabel: string;
};

export type Recipe = {
  id: string;
  productId: string;
  code: string;
  name: string;
  productionMode: ProductionMode;
  isDemo: boolean;
};

export type RecipeIngredient = {
  id: string;
  lineNo: number;
  ingredientKind: IngredientKind;
  displayName: string;
  greenBeanLotId: string | null;
  roastedLotId: string | null;
  componentSkuId: string | null;
  targetRatioBps: number;
};

export type RecipeVersion = {
  id: string;
  recipeId: string;
  versionLabel: string;
  status: RecipeVersionStatus;
  baseWeightGrams: number;
  ratioToleranceBps: number;
  notes: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PackagingBom = {
  id: string;
  recipeVersionId: string;
  skuId: string;
  netWeightGrams: number;
  labelVersion: string | null;
  outerPackNote: string | null;
  allowedLossBps: number;
  batchDateRule: string | null;
  lines: Array<{
    id: string;
    lineNo: number;
    materialCode: string;
    materialName: string;
    quantityPerBag: number;
    unit: string;
  }>;
};

export type RecipeDetail = {
  recipe: Recipe;
  product: Product;
  versions: Array<RecipeVersion & { ingredients: RecipeIngredient[] }>;
  packagingBom: PackagingBom | null;
};

function writeAudit(
  db: DatabaseSync,
  action: string,
  entityType: string,
  entityId: string,
  details: unknown,
) {
  db.prepare(
    `INSERT INTO audit_logs (id, owner_id, action, entity_type, entity_id, details_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    crypto.randomUUID(),
    LOCAL_OWNER_ID,
    action,
    entityType,
    entityId,
    JSON.stringify(details),
    new Date().toISOString(),
  );
}

function countProductionRefs(db: DatabaseSync, versionId: string): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS c FROM production_runs WHERE recipe_version_id = ?`,
    )
    .get(versionId) as { c: number };
  return Number(row.c);
}

function mapProduct(row: Record<string, unknown>): Product {
  return {
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    flavorDirection: (row.flavor_direction as string | null) ?? null,
    isDemo: Boolean(row.is_demo),
  };
}

function mapRecipe(row: Record<string, unknown>): Recipe {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    code: String(row.code),
    name: String(row.name),
    productionMode: row.production_mode as ProductionMode,
    isDemo: Boolean(row.is_demo),
  };
}

function mapVersion(row: Record<string, unknown>): RecipeVersion {
  return {
    id: String(row.id),
    recipeId: String(row.recipe_id),
    versionLabel: String(row.version_label),
    status: row.status as RecipeVersionStatus,
    baseWeightGrams: Number(row.base_weight_grams),
    ratioToleranceBps: Number(row.ratio_tolerance_bps),
    notes: (row.notes as string | null) ?? null,
    publishedAt: (row.published_at as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapIngredient(row: Record<string, unknown>): RecipeIngredient {
  return {
    id: String(row.id),
    lineNo: Number(row.line_no),
    ingredientKind: row.ingredient_kind as IngredientKind,
    displayName: String(row.display_name),
    greenBeanLotId: (row.green_bean_lot_id as string | null) ?? null,
    roastedLotId: (row.roasted_lot_id as string | null) ?? null,
    componentSkuId: (row.component_sku_id as string | null) ?? null,
    targetRatioBps: Number(row.target_ratio_bps),
  };
}

export function listRecipes(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): Array<{
  recipe: Recipe;
  productName: string;
  latestVersionLabel: string | null;
  latestStatus: RecipeVersionStatus | null;
}> {
  const rows = db
    .prepare(
      `SELECT r.*, p.name AS product_name,
              (SELECT version_label FROM recipe_versions v
               WHERE v.recipe_id = r.id ORDER BY v.created_at DESC LIMIT 1) AS latest_version,
              (SELECT status FROM recipe_versions v
               WHERE v.recipe_id = r.id ORDER BY v.created_at DESC LIMIT 1) AS latest_status
       FROM recipes r
       JOIN products p ON p.id = r.product_id
       WHERE r.owner_id = ?
       ORDER BY r.created_at DESC`,
    )
    .all(ownerId) as Record<string, unknown>[];
  return rows.map((row) => ({
    recipe: mapRecipe(row),
    productName: String(row.product_name),
    latestVersionLabel: (row.latest_version as string | null) ?? null,
    latestStatus: (row.latest_status as RecipeVersionStatus | null) ?? null,
  }));
}

export function getRecipeDetail(
  db: DbHandle,
  recipeId: string,
  ownerId = LOCAL_OWNER_ID,
): RecipeDetail | null {
  const recipeRow = db
    .prepare(`SELECT * FROM recipes WHERE id = ? AND owner_id = ?`)
    .get(recipeId, ownerId) as Record<string, unknown> | undefined;
  if (!recipeRow) return null;
  const productRow = db
    .prepare(`SELECT * FROM products WHERE id = ?`)
    .get(String(recipeRow.product_id)) as Record<string, unknown>;
  const versions = db
    .prepare(
      `SELECT * FROM recipe_versions WHERE recipe_id = ? ORDER BY created_at DESC`,
    )
    .all(recipeId) as Record<string, unknown>[];

  const detailed = versions.map((v) => {
    const ingredients = db
      .prepare(
        `SELECT * FROM recipe_ingredients WHERE recipe_version_id = ? ORDER BY line_no`,
      )
      .all(String(v.id)) as Record<string, unknown>[];
    return {
      ...mapVersion(v),
      ingredients: ingredients.map(mapIngredient),
    };
  });

  const bomRow = db
    .prepare(
      `SELECT b.* FROM packaging_boms b
       JOIN recipe_versions v ON v.id = b.recipe_version_id
       WHERE v.recipe_id = ?
       ORDER BY b.created_at DESC LIMIT 1`,
    )
    .get(recipeId) as Record<string, unknown> | undefined;

  let packagingBom: PackagingBom | null = null;
  if (bomRow) {
    const lines = db
      .prepare(
        `SELECT * FROM packaging_bom_lines WHERE packaging_bom_id = ? ORDER BY line_no`,
      )
      .all(String(bomRow.id)) as Record<string, unknown>[];
    packagingBom = {
      id: String(bomRow.id),
      recipeVersionId: String(bomRow.recipe_version_id),
      skuId: String(bomRow.sku_id),
      netWeightGrams: Number(bomRow.net_weight_grams),
      labelVersion: (bomRow.label_version as string | null) ?? null,
      outerPackNote: (bomRow.outer_pack_note as string | null) ?? null,
      allowedLossBps: Number(bomRow.allowed_loss_bps),
      batchDateRule: (bomRow.batch_date_rule as string | null) ?? null,
      lines: lines.map((l) => ({
        id: String(l.id),
        lineNo: Number(l.line_no),
        materialCode: String(l.material_code),
        materialName: String(l.material_name),
        quantityPerBag: Number(l.quantity_per_bag),
        unit: String(l.unit),
      })),
    };
  }

  return {
    recipe: mapRecipe(recipeRow),
    product: mapProduct(productRow),
    versions: detailed,
    packagingBom,
  };
}

export function createRecipeWithVersion(
  db: DbHandle,
  input: {
    productId?: string;
    productCode?: string;
    productName?: string;
    flavorDirection?: string | null;
    recipeCode: string;
    recipeName: string;
    productionMode: ProductionMode;
    versionLabel?: string;
    baseWeightGrams: number;
    ratioToleranceBps?: number;
    notes?: string | null;
    ingredients: Array<{
      displayName: string;
      ingredientKind: IngredientKind;
      targetRatioBps: number;
      greenBeanLotId?: string | null;
      roastedLotId?: string | null;
      componentSkuId?: string | null;
    }>;
    isDemo?: boolean;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<RecipeDetail> {
  const ratio = validateRatioSum(
    input.ingredients.map((i) => ({
      targetRatioBps: i.targetRatioBps,
      name: i.displayName,
    })),
    input.ratioToleranceBps ?? 50,
  );
  if (!ratio.ok) return ratio;
  if (!Number.isInteger(input.baseWeightGrams) || input.baseWeightGrams <= 0) {
    return err("INVALID_INPUT", "基准重量须为正整数克");
  }

  return withTransaction(db, () => {
    const now = new Date().toISOString();
    let productId = input.productId ?? null;
    if (productId) {
      const existing = db
        .prepare(`SELECT id FROM products WHERE id = ? AND owner_id = ?`)
        .get(productId, ownerId);
      if (!existing) return err("NOT_FOUND", "找不到产品");
    } else {
      if (!input.productCode || !input.productName) {
        return err("INVALID_INPUT", "新建产品须提供编码与名称");
      }
      productId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO products (id, owner_id, code, name, flavor_direction, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        productId,
        ownerId,
        input.productCode,
        input.productName,
        input.flavorDirection ?? null,
        input.isDemo ? 1 : 0,
        now,
        now,
      );
    }

    const recipeId = crypto.randomUUID();
    const versionId = crypto.randomUUID();

    db.prepare(
      `INSERT INTO recipes (id, owner_id, product_id, code, name, production_mode, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      recipeId,
      ownerId,
      productId,
      input.recipeCode,
      input.recipeName,
      input.productionMode,
      input.isDemo ? 1 : 0,
      now,
      now,
    );

    db.prepare(
      `INSERT INTO recipe_versions
       (id, recipe_id, version_label, status, base_weight_grams, ratio_tolerance_bps, notes, created_at, updated_at)
       VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?)`,
    ).run(
      versionId,
      recipeId,
      input.versionLabel ?? "v1",
      input.baseWeightGrams,
      input.ratioToleranceBps ?? 50,
      input.notes ?? null,
      now,
      now,
    );

    input.ingredients.forEach((ing, idx) => {
      db.prepare(
        `INSERT INTO recipe_ingredients
         (id, recipe_version_id, line_no, ingredient_kind, display_name,
          green_bean_lot_id, roasted_lot_id, component_sku_id, target_ratio_bps)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        crypto.randomUUID(),
        versionId,
        idx + 1,
        ing.ingredientKind,
        ing.displayName,
        ing.greenBeanLotId ?? null,
        ing.roastedLotId ?? null,
        ing.componentSkuId ?? null,
        ing.targetRatioBps,
      );
    });

    writeAudit(db, "recipe.create", "recipe", recipeId, {
      versionId,
      productionMode: input.productionMode,
    });

    const detail = getRecipeDetail(db, recipeId, ownerId);
    if (!detail) throw new Error("recipe missing after create");
    return ok(detail);
  });
}

export function publishRecipeVersion(
  db: DbHandle,
  versionId: string,
  ownerId = LOCAL_OWNER_ID,
): Result<RecipeVersion> {
  return withTransaction(db, () => {
    const row = db
      .prepare(
        `SELECT v.* FROM recipe_versions v
         JOIN recipes r ON r.id = v.recipe_id
         WHERE v.id = ? AND r.owner_id = ?`,
      )
      .get(versionId, ownerId) as Record<string, unknown> | undefined;
    if (!row) return err("NOT_FOUND", "找不到配方版本");
    if (row.status === "published") {
      return err("CONFLICT", "版本已发布");
    }
    const ingredients = db
      .prepare(
        `SELECT target_ratio_bps, display_name FROM recipe_ingredients WHERE recipe_version_id = ?`,
      )
      .all(versionId) as Array<{ target_ratio_bps: number; display_name: string }>;
    const ratio = validateRatioSum(
      ingredients.map((i) => ({
        targetRatioBps: Number(i.target_ratio_bps),
        name: i.display_name,
      })),
      Number(row.ratio_tolerance_bps),
    );
    if (!ratio.ok) return ratio;

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE recipe_versions SET status = 'published', published_at = ?, updated_at = ? WHERE id = ?`,
    ).run(now, now, versionId);
    writeAudit(db, "recipe.publish", "recipe_version", versionId, {});
    const next = db
      .prepare(`SELECT * FROM recipe_versions WHERE id = ?`)
      .get(versionId) as Record<string, unknown>;
    return ok(mapVersion(next));
  });
}

export function createNextRecipeVersion(
  db: DbHandle,
  input: {
    recipeId: string;
    versionLabel: string;
    baseWeightGrams?: number;
    notes?: string | null;
    ingredients: Array<{
      displayName: string;
      ingredientKind: IngredientKind;
      targetRatioBps: number;
      greenBeanLotId?: string | null;
      roastedLotId?: string | null;
      componentSkuId?: string | null;
    }>;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<RecipeDetail> {
  const recipe = db
    .prepare(`SELECT * FROM recipes WHERE id = ? AND owner_id = ?`)
    .get(input.recipeId, ownerId) as Record<string, unknown> | undefined;
  if (!recipe) return err("NOT_FOUND", "找不到配方");

  const latest = db
    .prepare(
      `SELECT * FROM recipe_versions WHERE recipe_id = ? ORDER BY created_at DESC LIMIT 1`,
    )
    .get(input.recipeId) as Record<string, unknown> | undefined;

  const ratio = validateRatioSum(
    input.ingredients.map((i) => ({
      targetRatioBps: i.targetRatioBps,
      name: i.displayName,
    })),
    latest ? Number(latest.ratio_tolerance_bps) : 50,
  );
  if (!ratio.ok) return ratio;

  return withTransaction(db, () => {
    const now = new Date().toISOString();
    const versionId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO recipe_versions
       (id, recipe_id, version_label, status, base_weight_grams, ratio_tolerance_bps, notes, created_at, updated_at)
       VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?)`,
    ).run(
      versionId,
      input.recipeId,
      input.versionLabel,
      input.baseWeightGrams ??
        (latest ? Number(latest.base_weight_grams) : 1000),
      latest ? Number(latest.ratio_tolerance_bps) : 50,
      input.notes ?? null,
      now,
      now,
    );
    input.ingredients.forEach((ing, idx) => {
      db.prepare(
        `INSERT INTO recipe_ingredients
         (id, recipe_version_id, line_no, ingredient_kind, display_name,
          green_bean_lot_id, roasted_lot_id, component_sku_id, target_ratio_bps)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        crypto.randomUUID(),
        versionId,
        idx + 1,
        ing.ingredientKind,
        ing.displayName,
        ing.greenBeanLotId ?? null,
        ing.roastedLotId ?? null,
        ing.componentSkuId ?? null,
        ing.targetRatioBps,
      );
    });
    writeAudit(db, "recipe.version_create", "recipe_version", versionId, {
      from: latest ? String(latest.id) : null,
    });
    const detail = getRecipeDetail(db, input.recipeId, ownerId);
    if (!detail) throw new Error("missing");
    return ok(detail);
  });
}

export function replaceDraftIngredients(
  db: DbHandle,
  versionId: string,
  ingredients: Array<{
    displayName: string;
    ingredientKind: IngredientKind;
    targetRatioBps: number;
    greenBeanLotId?: string | null;
    roastedLotId?: string | null;
    componentSkuId?: string | null;
  }>,
  ownerId = LOCAL_OWNER_ID,
): Result<RecipeDetail> {
  const row = db
    .prepare(
      `SELECT v.*, r.id AS recipe_id FROM recipe_versions v
       JOIN recipes r ON r.id = v.recipe_id
       WHERE v.id = ? AND r.owner_id = ?`,
    )
    .get(versionId, ownerId) as Record<string, unknown> | undefined;
  if (!row) return err("NOT_FOUND", "找不到配方版本");

  const mutable = assertRecipeVersionMutable({
    status: row.status as RecipeVersionStatus,
    productionReferenceCount: countProductionRefs(db, versionId),
  });
  if (!mutable.ok) return mutable;
  if (row.status !== "draft") {
    return err("CONFLICT", "仅草稿版本可改原料，请新建版本");
  }

  const ratio = validateRatioSum(
    ingredients.map((i) => ({
      targetRatioBps: i.targetRatioBps,
      name: i.displayName,
    })),
    Number(row.ratio_tolerance_bps),
  );
  if (!ratio.ok) return ratio;

  return withTransaction(db, () => {
    db.prepare(`DELETE FROM recipe_ingredients WHERE recipe_version_id = ?`).run(
      versionId,
    );
    ingredients.forEach((ing, idx) => {
      db.prepare(
        `INSERT INTO recipe_ingredients
         (id, recipe_version_id, line_no, ingredient_kind, display_name,
          green_bean_lot_id, roasted_lot_id, component_sku_id, target_ratio_bps)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        crypto.randomUUID(),
        versionId,
        idx + 1,
        ing.ingredientKind,
        ing.displayName,
        ing.greenBeanLotId ?? null,
        ing.roastedLotId ?? null,
        ing.componentSkuId ?? null,
        ing.targetRatioBps,
      );
    });
    db.prepare(`UPDATE recipe_versions SET updated_at = ? WHERE id = ?`).run(
      new Date().toISOString(),
      versionId,
    );
    const detail = getRecipeDetail(db, String(row.recipe_id), ownerId);
    if (!detail) throw new Error("missing");
    return ok(detail);
  });
}

export function createSkuAndPackagingBom(
  db: DbHandle,
  input: {
    productId: string;
    skuCode: string;
    skuName: string;
    netWeightGrams: number;
    recipeVersionId: string;
    labelVersion?: string | null;
    outerPackNote?: string | null;
    allowedLossBps?: number;
    batchDateRule?: string | null;
    materials: Array<{
      materialCode: string;
      materialName: string;
      quantityPerBag: number;
      unit?: string;
    }>;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<PackagingBom> {
  const version = db
    .prepare(
      `SELECT v.*, r.owner_id, r.product_id FROM recipe_versions v
       JOIN recipes r ON r.id = v.recipe_id
       WHERE v.id = ? AND r.owner_id = ?`,
    )
    .get(input.recipeVersionId, ownerId) as Record<string, unknown> | undefined;
  if (!version) return err("NOT_FOUND", "找不到配方版本");
  if (String(version.product_id) !== input.productId) {
    return err("INVALID_INPUT", "SKU 所属产品与配方不一致");
  }
  if (input.materials.length === 0) {
    return err("INVALID_INPUT", "包装 BOM 至少一条包材");
  }

  return withTransaction(db, () => {
    const now = new Date().toISOString();
    const skuId = crypto.randomUUID();
    const bomId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO skus (id, owner_id, product_id, code, name, net_weight_grams, unit_label, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, '袋', ?, ?)`,
    ).run(
      skuId,
      ownerId,
      input.productId,
      input.skuCode,
      input.skuName,
      input.netWeightGrams,
      now,
      now,
    );
    db.prepare(
      `INSERT INTO packaging_boms
       (id, owner_id, recipe_version_id, sku_id, net_weight_grams, label_version,
        outer_pack_note, allowed_loss_bps, batch_date_rule, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      bomId,
      ownerId,
      input.recipeVersionId,
      skuId,
      input.netWeightGrams,
      input.labelVersion ?? null,
      input.outerPackNote ?? null,
      input.allowedLossBps ?? 0,
      input.batchDateRule ?? null,
      now,
      now,
    );
    input.materials.forEach((m, idx) => {
      db.prepare(
        `INSERT INTO packaging_bom_lines
         (id, packaging_bom_id, line_no, material_code, material_name, quantity_per_bag, unit)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        crypto.randomUUID(),
        bomId,
        idx + 1,
        m.materialCode,
        m.materialName,
        m.quantityPerBag,
        m.unit ?? "pcs",
      );
    });
    writeAudit(db, "packaging_bom.create", "packaging_bom", bomId, {
      skuId,
    });
    const recipeId = (
      db
        .prepare(`SELECT recipe_id FROM recipe_versions WHERE id = ?`)
        .get(input.recipeVersionId) as { recipe_id: string }
    ).recipe_id;
    const full = getRecipeDetail(db, recipeId, ownerId);
    if (!full?.packagingBom) throw new Error("bom missing");
    return ok(full.packagingBom);
  });
}

/** 确保演示用产品/配方/包材存在（标注演示数据）。 */
export function ensureDemoRecipeCatalog(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): RecipeDetail {
  const existing = db
    .prepare(
      `SELECT id FROM recipes WHERE owner_id = ? AND code = ? LIMIT 1`,
    )
    .get(ownerId, "RCP-DEMO-BLEND") as { id: string } | undefined;
  if (existing) {
    const detail = getRecipeDetail(db, existing.id, ownerId);
    if (detail) return detail;
  }

  const created = createRecipeWithVersion(db, {
    productCode: "PRD-DEMO-MORNING",
    productName: "晨间拼配（演示）",
    flavorDirection: "明亮果酸 · 演示用，非商业秘密配方",
    recipeCode: "RCP-DEMO-BLEND",
    recipeName: "晨间拼配 · 烘焙后（演示）",
    productionMode: "post_roast_blend",
    versionLabel: "v1",
    baseWeightGrams: 1000,
    notes: "演示配方：仅供内部管理演练。",
    ingredients: [
      {
        displayName: "组分 A（演示）",
        ingredientKind: "roasted_lot",
        targetRatioBps: 6000,
      },
      {
        displayName: "组分 B（演示）",
        ingredientKind: "roasted_lot",
        targetRatioBps: 4000,
      },
    ],
    isDemo: true,
  });
  if (!created.ok) throw new Error(created.error.message);
  publishRecipeVersion(db, created.value.versions[0]!.id, ownerId);

  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO packaging_materials
     (id, owner_id, code, name, unit, on_hand_qty, unit_cost_minor, currency_code, is_demo, created_at, updated_at)
     VALUES (?, ?, 'BAG-227-DEMO', '227g 阀袋（演示）', 'pcs', 200, 80, 'CNY', 1, ?, ?)`,
  ).run(crypto.randomUUID(), ownerId, now, now);

  const pack = createRecipeWithVersion(db, {
    productId: created.value.product.id,
    recipeCode: "RCP-DEMO-PACK",
    recipeName: "晨间拼配 · 包装（演示）",
    productionMode: "packaging_bom",
    versionLabel: "v1",
    baseWeightGrams: 2270,
    ingredients: [
      {
        displayName: "散豆（演示）",
        ingredientKind: "roasted_lot",
        targetRatioBps: 10000,
      },
    ],
    isDemo: true,
  });
  if (!pack.ok) throw new Error(pack.error.message);
  publishRecipeVersion(db, pack.value.versions[0]!.id, ownerId);
  const bom = createSkuAndPackagingBom(db, {
    productId: created.value.product.id,
    skuCode: "SKU-DEMO-227",
    skuName: "晨间拼配 227g（演示）",
    netWeightGrams: 227,
    recipeVersionId: pack.value.versions[0]!.id,
    labelVersion: "LBL-DEMO-1",
    allowedLossBps: 100,
    batchDateRule: "包装日 = 生产完成日",
    materials: [
      {
        materialCode: "BAG-227-DEMO",
        materialName: "227g 阀袋（演示）",
        quantityPerBag: 1,
        unit: "pcs",
      },
    ],
  });
  if (!bom.ok) throw new Error(bom.error.message);

  return getRecipeDetail(db, created.value.recipe.id, ownerId)!;
}

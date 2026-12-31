import type { DatabaseSync } from "node:sqlite";
import {
  allocateUnitCostToGoodOutput,
  calculateBlendIngredientPlan,
  calculatePackagingRequirement,
  calculatePostRoastBlendCost,
  type ProductionMode,
} from "@/domain/recipe";
import { err, ok, type Result } from "@/domain/result";
import { withTransaction, type DbHandle } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";
import type { ProductionRunStatus } from "@/lib/recipe-labels";

export type ProductionRunType = "blend_pre" | "blend_post" | "packaging";

export type ProductionRun = {
  id: string;
  runType: ProductionRunType;
  status: ProductionRunStatus;
  recipeVersionId: string | null;
  packagingBomId: string | null;
  code: string;
  title: string;
  targetInputGrams: number | null;
  targetBags: number | null;
  actualGoodOutputGrams: number | null;
  actualGoodBags: number | null;
  lossGrams: number | null;
  lossReason: string | null;
  totalCostMinor: number | null;
  unitCostMinor: number | null;
  currencyCode: string;
  isDemo: boolean;
  completedAt: string | null;
  createdAt: string;
};

export type ProductionRunDetail = {
  run: ProductionRun;
  inputs: Array<{
    id: string;
    lineNo: number;
    inputKind: string;
    displayName: string;
    roastedLotId: string | null;
    packagingMaterialId: string | null;
    quantityGrams: number | null;
    quantityCount: number | null;
    unitCostMinor: number;
  }>;
  outputs: Array<{
    id: string;
    lineNo: number;
    outputKind: string;
    displayName: string;
    roastedLotId: string | null;
    finishedLotId: string | null;
    quantityGrams: number | null;
    quantityBags: number | null;
    unitCostMinor: number | null;
  }>;
  costEntries: Array<{
    id: string;
    kind: string;
    amountMinor: number;
    currencyCode: string;
    notes: string | null;
  }>;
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

function mapRun(row: Record<string, unknown>): ProductionRun {
  return {
    id: String(row.id),
    runType: row.run_type as ProductionRunType,
    status: row.status as ProductionRunStatus,
    recipeVersionId: (row.recipe_version_id as string | null) ?? null,
    packagingBomId: (row.packaging_bom_id as string | null) ?? null,
    code: String(row.code),
    title: String(row.title),
    targetInputGrams:
      row.target_input_grams == null ? null : Number(row.target_input_grams),
    targetBags: row.target_bags == null ? null : Number(row.target_bags),
    actualGoodOutputGrams:
      row.actual_good_output_grams == null
        ? null
        : Number(row.actual_good_output_grams),
    actualGoodBags:
      row.actual_good_bags == null ? null : Number(row.actual_good_bags),
    lossGrams: row.loss_grams == null ? null : Number(row.loss_grams),
    lossReason: (row.loss_reason as string | null) ?? null,
    totalCostMinor:
      row.total_cost_minor == null ? null : Number(row.total_cost_minor),
    unitCostMinor:
      row.unit_cost_minor == null ? null : Number(row.unit_cost_minor),
    currencyCode: String(row.currency_code ?? "CNY"),
    isDemo: Boolean(row.is_demo),
    completedAt: (row.completed_at as string | null) ?? null,
    createdAt: String(row.created_at),
  };
}

function getRunDetail(
  db: DatabaseSync,
  runId: string,
  ownerId: string,
): ProductionRunDetail | null {
  const row = db
    .prepare(`SELECT * FROM production_runs WHERE id = ? AND owner_id = ?`)
    .get(runId, ownerId) as Record<string, unknown> | undefined;
  if (!row) return null;
  const inputs = db
    .prepare(
      `SELECT * FROM production_inputs WHERE production_run_id = ? ORDER BY line_no`,
    )
    .all(runId) as Record<string, unknown>[];
  const outputs = db
    .prepare(
      `SELECT * FROM production_outputs WHERE production_run_id = ? ORDER BY line_no`,
    )
    .all(runId) as Record<string, unknown>[];
  const costEntries = db
    .prepare(
      `SELECT * FROM cost_entries WHERE production_run_id = ? ORDER BY created_at`,
    )
    .all(runId) as Record<string, unknown>[];
  return {
    run: mapRun(row),
    inputs: inputs.map((i) => ({
      id: String(i.id),
      lineNo: Number(i.line_no),
      inputKind: String(i.input_kind),
      displayName: String(i.display_name),
      roastedLotId: (i.roasted_lot_id as string | null) ?? null,
      packagingMaterialId: (i.packaging_material_id as string | null) ?? null,
      quantityGrams: i.quantity_grams == null ? null : Number(i.quantity_grams),
      quantityCount:
        i.quantity_count == null ? null : Number(i.quantity_count),
      unitCostMinor: Number(i.unit_cost_minor),
    })),
    outputs: outputs.map((o) => ({
      id: String(o.id),
      lineNo: Number(o.line_no),
      outputKind: String(o.output_kind),
      displayName: String(o.display_name),
      roastedLotId: (o.roasted_lot_id as string | null) ?? null,
      finishedLotId: (o.finished_lot_id as string | null) ?? null,
      quantityGrams:
        o.quantity_grams == null ? null : Number(o.quantity_grams),
      quantityBags: o.quantity_bags == null ? null : Number(o.quantity_bags),
      unitCostMinor:
        o.unit_cost_minor == null ? null : Number(o.unit_cost_minor),
    })),
    costEntries: costEntries.map((c) => ({
      id: String(c.id),
      kind: String(c.kind),
      amountMinor: Number(c.amount_minor),
      currencyCode: String(c.currency_code),
      notes: (c.notes as string | null) ?? null,
    })),
  };
}

export function listProductionRuns(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
  runType?: ProductionRunType,
): ProductionRun[] {
  const rows = runType
    ? (db
        .prepare(
          `SELECT * FROM production_runs WHERE owner_id = ? AND run_type = ?
           ORDER BY created_at DESC`,
        )
        .all(ownerId, runType) as Record<string, unknown>[])
    : (db
        .prepare(
          `SELECT * FROM production_runs WHERE owner_id = ? ORDER BY created_at DESC`,
        )
        .all(ownerId) as Record<string, unknown>[]);
  return rows.map(mapRun);
}

export function getProductionRunDetail(
  db: DbHandle,
  runId: string,
  ownerId = LOCAL_OWNER_ID,
): ProductionRunDetail | null {
  return getRunDetail(db, runId, ownerId);
}

/**
 * 烘焙前拼配计划：按生豆重量基准拆分原料，记录生产运行与成本估算。
 * 实际生豆扣减仍走烘焙领料流水（不在此绕过库存服务）。
 */
export function createPreRoastBlendPlan(
  db: DbHandle,
  input: {
    recipeVersionId: string;
    title: string;
    targetInputGrams: number;
    lots: Array<{
      greenBeanLotId: string;
      displayName?: string;
      unitCostPerGramMinor?: number;
    }>;
    idempotencyKey: string;
    isDemo?: boolean;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<ProductionRunDetail> {
  return withTransaction(db, () => {
    const existing = db
      .prepare(
        `SELECT id FROM production_runs WHERE owner_id = ? AND idempotency_key = ?`,
      )
      .get(ownerId, input.idempotencyKey) as { id: string } | undefined;
    if (existing) {
      const detail = getRunDetail(db, existing.id, ownerId);
      if (detail) return ok(detail, ["幂等：生产计划已存在"]);
    }

    const version = db
      .prepare(
        `SELECT v.*, r.production_mode
         FROM recipe_versions v
         JOIN recipes r ON r.id = v.recipe_id
         WHERE v.id = ? AND r.owner_id = ?`,
      )
      .get(input.recipeVersionId, ownerId) as Record<string, unknown> | undefined;
    if (!version) return err("NOT_FOUND", "找不到配方版本");
    if (version.status !== "published") {
      return err("CONFLICT", "仅已发布配方版本可用于生产");
    }
    if ((version.production_mode as ProductionMode) !== "pre_roast_blend") {
      return err("INVALID_INPUT", "该版本不是烘焙前拼配配方");
    }

    const ingredients = db
      .prepare(
        `SELECT * FROM recipe_ingredients WHERE recipe_version_id = ? ORDER BY line_no`,
      )
      .all(input.recipeVersionId) as Record<string, unknown>[];

    const plan = calculateBlendIngredientPlan(
      input.targetInputGrams,
      ingredients.map((ing) => ({
        lineNo: Number(ing.line_no),
        name: String(ing.display_name),
        targetRatioBps: Number(ing.target_ratio_bps),
        ingredientKind: "green_lot" as const,
      })),
      Number(version.ratio_tolerance_bps),
    );
    if (!plan.ok) return plan;
    if (input.lots.length !== plan.value.length) {
      return err(
        "INVALID_INPUT",
        `须为每条原料指定生豆 Lot（需要 ${plan.value.length} 个）`,
      );
    }

    for (let i = 0; i < plan.value.length; i++) {
      const lotId = input.lots[i]!.greenBeanLotId;
      const lot = db
        .prepare(`SELECT id FROM green_bean_lots WHERE id = ? AND owner_id = ?`)
        .get(lotId, ownerId);
      if (!lot) return err("NOT_FOUND", `找不到生豆 Lot ${lotId}`);
    }

    const cost = calculatePostRoastBlendCost(
      plan.value.map((line, i) => ({
        quantityGrams: line.plannedGrams,
        unitCostPerGramMinor: input.lots[i]!.unitCostPerGramMinor ?? 0,
      })),
    );
    if (!cost.ok) return cost;

    const now = new Date().toISOString();
    const runId = crypto.randomUUID();
    const code = `PR-PRE-${Date.now().toString(36).toUpperCase()}`;
    db.prepare(
      `INSERT INTO production_runs
       (id, owner_id, run_type, status, recipe_version_id, code, title,
        target_input_grams, actual_good_output_grams, total_cost_minor, unit_cost_minor,
        currency_code, idempotency_key, is_demo, completed_at, created_at, updated_at)
       VALUES (?, ?, 'blend_pre', 'completed', ?, ?, ?, ?, ?, ?, ?, 'CNY', ?, ?, ?, ?, ?)`,
    ).run(
      runId,
      ownerId,
      input.recipeVersionId,
      code,
      input.title,
      input.targetInputGrams,
      input.targetInputGrams,
      cost.value.totalCostMinor,
      cost.value.unitCostPerGramMinor,
      input.idempotencyKey,
      input.isDemo ? 1 : 0,
      now,
      now,
      now,
    );

    plan.value.forEach((line, i) => {
      const lotMeta = input.lots[i]!;
      db.prepare(
        `INSERT INTO production_inputs
         (id, production_run_id, line_no, input_kind, display_name, green_bean_lot_id,
          quantity_grams, unit_cost_minor, currency_code)
         VALUES (?, ?, ?, 'green_lot', ?, ?, ?, ?, 'CNY')`,
      ).run(
        crypto.randomUUID(),
        runId,
        line.lineNo,
        lotMeta.displayName ?? line.name,
        lotMeta.greenBeanLotId,
        line.plannedGrams,
        lotMeta.unitCostPerGramMinor ?? 0,
      );
    });

    db.prepare(
      `INSERT INTO production_outputs
       (id, production_run_id, line_no, output_kind, display_name, quantity_grams, unit_cost_minor, currency_code)
       VALUES (?, ?, 1, 'pre_roast_blend_plan', '烘焙前拼配计划（待领料）', ?, ?, 'CNY')`,
    ).run(
      crypto.randomUUID(),
      runId,
      input.targetInputGrams,
      cost.value.unitCostPerGramMinor,
    );

    db.prepare(
      `INSERT INTO cost_entries
       (id, owner_id, production_run_id, kind, amount_minor, currency_code, notes, created_at)
       VALUES (?, ?, ?, 'green_blend_plan', ?, 'CNY', '烘焙前拼配计划成本（生豆基准；扣减走领料）', ?)`,
    ).run(
      crypto.randomUUID(),
      ownerId,
      runId,
      cost.value.totalCostMinor,
      now,
    );

    writeAudit(db, "production.blend_pre", "production_run", runId, {
      targetInputGrams: input.targetInputGrams,
    });

    const detail = getRunDetail(db, runId, ownerId);
    if (!detail) throw new Error("missing");
    return ok(detail);
  });
}

/**
 * 烘焙后拼配：按配方比例扣减熟豆 Lot，生成新拼配熟豆 Lot，并记录成本。
 */
export function runPostRoastBlend(
  db: DbHandle,
  input: {
    recipeVersionId: string;
    title: string;
    targetInputGrams: number;
    lots: Array<{ roastedLotId: string; unitCostPerGramMinor?: number }>;
    idempotencyKey: string;
    isDemo?: boolean;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<ProductionRunDetail> {
  return withTransaction(db, () => {
    const existing = db
      .prepare(
        `SELECT id FROM production_runs WHERE owner_id = ? AND idempotency_key = ?`,
      )
      .get(ownerId, input.idempotencyKey) as { id: string } | undefined;
    if (existing) {
      const detail = getRunDetail(db, existing.id, ownerId);
      if (detail) return ok(detail, ["幂等：后拼配已处理"]);
    }

    const version = db
      .prepare(
        `SELECT v.*, r.production_mode, r.name AS recipe_name
         FROM recipe_versions v
         JOIN recipes r ON r.id = v.recipe_id
         WHERE v.id = ? AND r.owner_id = ?`,
      )
      .get(input.recipeVersionId, ownerId) as Record<string, unknown> | undefined;
    if (!version) return err("NOT_FOUND", "找不到配方版本");
    if (version.status !== "published") {
      return err("CONFLICT", "仅已发布配方版本可用于生产");
    }
    if ((version.production_mode as ProductionMode) !== "post_roast_blend") {
      return err("INVALID_INPUT", "该版本不是烘焙后拼配配方");
    }

    const ingredients = db
      .prepare(
        `SELECT * FROM recipe_ingredients WHERE recipe_version_id = ? ORDER BY line_no`,
      )
      .all(input.recipeVersionId) as Record<string, unknown>[];

    const plan = calculateBlendIngredientPlan(
      input.targetInputGrams,
      ingredients.map((ing) => ({
        lineNo: Number(ing.line_no),
        name: String(ing.display_name),
        targetRatioBps: Number(ing.target_ratio_bps),
        ingredientKind: "roasted_lot" as const,
      })),
      Number(version.ratio_tolerance_bps),
    );
    if (!plan.ok) return plan;
    if (input.lots.length !== plan.value.length) {
      return err(
        "INVALID_INPUT",
        `须为每条原料指定熟豆 Lot（需要 ${plan.value.length} 个）`,
      );
    }

    const resolvedLots: Array<{
      line: (typeof plan.value)[number];
      lot: Record<string, unknown>;
      unitCost: number;
    }> = [];
    for (let idx = 0; idx < plan.value.length; idx++) {
      const line = plan.value[idx]!;
      const lotId = input.lots[idx]!.roastedLotId;
      const lot = db
        .prepare(`SELECT * FROM roasted_lots WHERE id = ? AND owner_id = ?`)
        .get(lotId, ownerId) as Record<string, unknown> | undefined;
      if (!lot) return err("NOT_FOUND", `找不到熟豆 Lot ${lotId}`);
      if (String(lot.quality_status) !== "released") {
        return err(
          "QUALITY_BLOCKED",
          `${lot.lot_code} 未放行，不可用于拼配`,
          { qualityStatus: lot.quality_status },
        );
      }
      const onHand = Number(lot.on_hand_grams);
      if (onHand < line.plannedGrams) {
        return err(
          "INSUFFICIENT_STOCK",
          `${lot.lot_code} 可用 ${onHand}g，需要 ${line.plannedGrams}g`,
        );
      }
      resolvedLots.push({
        line,
        lot,
        unitCost: input.lots[idx]!.unitCostPerGramMinor ?? 0,
      });
    }

    const cost = calculatePostRoastBlendCost(
      resolvedLots.map((r) => ({
        quantityGrams: r.line.plannedGrams,
        unitCostPerGramMinor: r.unitCost,
      })),
    );
    if (!cost.ok) return cost;

    const now = new Date().toISOString();
    const runId = crypto.randomUUID();
    const code = `PR-BLEND-${Date.now().toString(36).toUpperCase()}`;

    db.prepare(
      `INSERT INTO production_runs
       (id, owner_id, run_type, status, recipe_version_id, code, title,
        target_input_grams, currency_code, idempotency_key, is_demo, created_at, updated_at)
       VALUES (?, ?, 'blend_post', 'draft', ?, ?, ?, ?, 'CNY', ?, ?, ?, ?)`,
    ).run(
      runId,
      ownerId,
      input.recipeVersionId,
      code,
      input.title,
      input.targetInputGrams,
      input.idempotencyKey,
      input.isDemo ? 1 : 0,
      now,
      now,
    );

    for (const r of resolvedLots) {
      db.prepare(
        `UPDATE roasted_lots SET on_hand_grams = on_hand_grams - ?, updated_at = ? WHERE id = ?`,
      ).run(r.line.plannedGrams, now, String(r.lot.id));
      db.prepare(
        `INSERT INTO production_inputs
         (id, production_run_id, line_no, input_kind, display_name, roasted_lot_id,
          quantity_grams, unit_cost_minor, currency_code)
         VALUES (?, ?, ?, 'roasted_lot', ?, ?, ?, ?, 'CNY')`,
      ).run(
        crypto.randomUUID(),
        runId,
        r.line.lineNo,
        `${r.line.name} · ${r.lot.lot_code}`,
        String(r.lot.id),
        r.line.plannedGrams,
        r.unitCost,
      );
    }

    const blendLotId = crypto.randomUUID();
    const blendCode = `RL-BLEND-${Date.now().toString(36).toUpperCase()}`;
    const anchorBatchId = String(resolvedLots[0]!.lot.roast_batch_id);

    db.prepare(
      `INSERT INTO roasted_lots
       (id, owner_id, roast_batch_id, lot_code, quality_status, on_hand_grams, measure_point, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'pending', ?, 'blend_post', ?, ?)`,
    ).run(
      blendLotId,
      ownerId,
      anchorBatchId,
      blendCode,
      input.targetInputGrams,
      now,
      now,
    );

    db.prepare(
      `INSERT INTO production_outputs
       (id, production_run_id, line_no, output_kind, display_name, roasted_lot_id,
        quantity_grams, unit_cost_minor, currency_code)
       VALUES (?, ?, 1, 'roasted_blend', ?, ?, ?, ?, 'CNY')`,
    ).run(
      crypto.randomUUID(),
      runId,
      blendCode,
      blendLotId,
      input.targetInputGrams,
      cost.value.unitCostPerGramMinor,
    );

    db.prepare(
      `INSERT INTO cost_entries
       (id, owner_id, production_run_id, kind, amount_minor, currency_code, notes, created_at)
       VALUES (?, ?, ?, 'blend_input', ?, 'CNY', '拼配投入成本（分母=合格产出克）', ?)`,
    ).run(
      crypto.randomUUID(),
      ownerId,
      runId,
      cost.value.totalCostMinor,
      now,
    );

    db.prepare(
      `UPDATE production_runs
       SET status = 'completed', actual_good_output_grams = ?, total_cost_minor = ?,
           unit_cost_minor = ?, completed_at = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      input.targetInputGrams,
      cost.value.totalCostMinor,
      cost.value.unitCostPerGramMinor,
      now,
      now,
      runId,
    );

    writeAudit(db, "production.blend_post", "production_run", runId, {
      blendLotId,
      targetInputGrams: input.targetInputGrams,
    });

    const detail = getRunDetail(db, runId, ownerId);
    if (!detail) throw new Error("missing run");
    return ok(detail);
  });
}

export function resolveRoastedLotUnitCostPerGramMinor(
  db: DbHandle,
  lot: Record<string, unknown>,
  ownerId: string,
): number | null {
  const lotId = String(lot.id);
  const blend = db.prepare(
    `SELECT po.unit_cost_minor
     FROM production_outputs po
     JOIN production_runs pr ON pr.id = po.production_run_id AND pr.owner_id = ?
     WHERE po.roasted_lot_id = ? AND po.output_kind = 'roasted_blend'
     ORDER BY pr.completed_at DESC LIMIT 1`,
  ).get(ownerId, lotId) as { unit_cost_minor: number | null } | undefined;
  if (blend?.unit_cost_minor != null) return Number(blend.unit_cost_minor);

  const roast = db.prepare(
    `SELECT rb.drop_output_grams
     FROM roast_batches rb
     WHERE rb.id = ? AND rb.owner_id = ?`,
  ).get(String(lot.roast_batch_id), ownerId) as { drop_output_grams: number | null } | undefined;
  if (!roast?.drop_output_grams || Number(roast.drop_output_grams) <= 0) return null;

  const inputs = db.prepare(
    `SELECT rbi.id, rbi.issued_grams, rbi.returned_grams, idl.unit_cost_per_gram_minor, idl.currency_code
     FROM roast_batch_inputs rbi
     LEFT JOIN inventory_documents doc ON doc.id = rbi.issue_document_id AND doc.owner_id = ? AND doc.status = 'posted'
     LEFT JOIN inventory_document_lines idl
       ON idl.document_id = doc.id
      AND idl.location_id = rbi.location_id
      AND idl.green_bean_lot_id = rbi.green_bean_lot_id
     WHERE rbi.roast_batch_id = ? AND rbi.issued_grams > rbi.returned_grams`,
  ).all(ownerId, String(lot.roast_batch_id)) as Array<{
    id: string;
    currency_code: string | null;
    issued_grams: number;
    returned_grams: number;
    unit_cost_per_gram_minor: number | null;
  }>;
  // Never drop a missing cost line, multiply ambiguous matches or add foreign currencies as CNY.
  if (!inputs.length || new Set(inputs.map((line) => line.id)).size !== inputs.length ||
      inputs.some((line) => line.currency_code !== "CNY" || line.unit_cost_per_gram_minor == null ||
        !Number.isSafeInteger(line.unit_cost_per_gram_minor) || line.unit_cost_per_gram_minor < 0)) return null;
  const inputCost = inputs.reduce((sum, line) =>
    sum + Math.max(0, Number(line.issued_grams) - Number(line.returned_grams)) * Number(line.unit_cost_per_gram_minor), 0);
  if (!Number.isSafeInteger(inputCost) || inputCost < 0) return null;
  return Math.round(inputCost / Number(roast.drop_output_grams));
}

/**
 * 包装生产：扣减散豆与包材，生成成品 Lot（袋）。
 * 破袋/超差等损耗须单独记录原因，不计入合格产出分母。
 */
export function runPackagingProduction(
  db: DbHandle,
  input: {
    packagingBomId: string;
    roastedLotId?: string;
    roastedLotInputs?: Array<{
      roastedLotId: string;
      quantityGrams: number;
      unitCostPerGramMinor?: number;
    }>;
    title: string;
    targetBags: number;
    goodBags: number;
    lossGrams?: number;
    lossReason?: string | null;
    roastedUnitCostPerGramMinor?: number;
    idempotencyKey: string;
    isDemo?: boolean;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<ProductionRunDetail> {
  if (input.goodBags > input.targetBags) {
    return err("INVALID_INPUT", "合格袋数不能超过目标袋数");
  }
  if (!Number.isInteger(input.goodBags) || input.goodBags <= 0) {
    return err("INVALID_INPUT", "合格袋数须为正整数");
  }

  return withTransaction(db, () => {
    const existing = db
      .prepare(
        `SELECT id FROM production_runs WHERE owner_id = ? AND idempotency_key = ?`,
      )
      .get(ownerId, input.idempotencyKey) as { id: string } | undefined;
    if (existing) {
      const detail = getRunDetail(db, existing.id, ownerId);
      if (detail) return ok(detail, ["幂等：包装生产已处理"]);
    }

    const bom = db
      .prepare(`SELECT * FROM packaging_boms WHERE id = ? AND owner_id = ?`)
      .get(input.packagingBomId, ownerId) as Record<string, unknown> | undefined;
    if (!bom) return err("NOT_FOUND", "找不到包装 BOM");

    const bomLines = db
      .prepare(
        `SELECT * FROM packaging_bom_lines WHERE packaging_bom_id = ? ORDER BY line_no`,
      )
      .all(input.packagingBomId) as Record<string, unknown>[];

    const req = calculatePackagingRequirement(input.goodBags, {
      netWeightGrams: Number(bom.net_weight_grams),
      allowedLossBps: Number(bom.allowed_loss_bps),
      materials: bomLines.map((l) => ({
        materialCode: String(l.material_code),
        quantityPerBag: Number(l.quantity_per_bag),
        unit: String(l.unit),
      })),
    });
    if (!req.ok) return req;

    const lossGrams = input.lossGrams ?? 0;
    if (lossGrams < 0 || !Number.isInteger(lossGrams)) {
      return err("INVALID_INPUT", "损耗克数无效");
    }
    if (lossGrams > 0 && !input.lossReason?.trim()) {
      return err("INVALID_INPUT", "有损耗时须填写差异原因（破袋/超差/残留等）");
    }
    if (lossGrams > req.value.allowedLossGrams) {
      return err(
        "INVALID_INPUT",
        `损耗 ${lossGrams}g 超过 BOM 允许上限 ${req.value.allowedLossGrams}g`,
      );
    }

    const coffeeNeeded = req.value.coffeeGramsNeeded + lossGrams;

    const requestedInputs = input.roastedLotInputs?.length
      ? input.roastedLotInputs
      : input.roastedLotId
        ? [{ roastedLotId: input.roastedLotId, quantityGrams: coffeeNeeded, unitCostPerGramMinor: input.roastedUnitCostPerGramMinor }]
        : [];
    if (!requestedInputs.length) return err("INVALID_INPUT", "至少选择一个熟豆批次");
    if (requestedInputs.some((item) =>
      !item.roastedLotId || !Number.isInteger(item.quantityGrams) || item.quantityGrams <= 0 ||
      (item.unitCostPerGramMinor != null &&
        (!Number.isInteger(item.unitCostPerGramMinor) || item.unitCostPerGramMinor < 0))
    )) return err("INVALID_INPUT", "熟豆投入批次或克数无效");
    const inputTotalGrams = requestedInputs.reduce((sum, item) => sum + item.quantityGrams, 0);
    if (inputTotalGrams !== coffeeNeeded) {
      return err("INVALID_INPUT", `熟豆投入合计须为 ${coffeeNeeded}g，当前为 ${inputTotalGrams}g`);
    }
    const resolvedRoastedInputs: Array<{
      lot: Record<string, unknown>;
      roastedLotId: string;
      quantityGrams: number;
      unitCostPerGramMinor: number;
    }> = [];
    const seenLotIds = new Set<string>();
    for (const item of requestedInputs) {
      if (seenLotIds.has(item.roastedLotId)) return err("INVALID_INPUT", "同一熟豆批次请合并为一行");
      seenLotIds.add(item.roastedLotId);
      const lot = db.prepare(`SELECT * FROM roasted_lots WHERE id = ? AND owner_id = ?`)
        .get(item.roastedLotId, ownerId) as Record<string, unknown> | undefined;
      if (!lot) return err("NOT_FOUND", "找不到熟豆散豆 Lot");
      if (String(lot.quality_status) !== "released") {
        return err("QUALITY_BLOCKED", "散豆未放行，不可包装", { qualityStatus: lot.quality_status });
      }
      if (Number(lot.on_hand_grams) < item.quantityGrams) {
        return err("INSUFFICIENT_STOCK",
          `散豆批次 ${lot.lot_code} 库存不足：可用 ${lot.on_hand_grams}g，需要 ${item.quantityGrams}g`);
      }
      resolvedRoastedInputs.push({
        lot, roastedLotId: item.roastedLotId, quantityGrams: item.quantityGrams,
        unitCostPerGramMinor: item.unitCostPerGramMinor ?? input.roastedUnitCostPerGramMinor ?? resolveRoastedLotUnitCostPerGramMinor(db, lot, ownerId) ?? -1,
      });
    }

    if (resolvedRoastedInputs.some((item) => item.unitCostPerGramMinor < 0)) {
      return err("COST_UNAVAILABLE", "部分熟豆批次无法从真实烘焙领料成本计算单位成本；请先补齐生豆入库成本与烘焙出豆记录，再进行包装。");
    }

    const materialsResolved: Array<{
      need: (typeof req.value.materials)[number];
      mat: Record<string, unknown>;
    }> = [];
    for (const need of req.value.materials) {
      const mat = db
        .prepare(
          `SELECT * FROM packaging_materials WHERE owner_id = ? AND code = ?`,
        )
        .get(ownerId, need.materialCode) as Record<string, unknown> | undefined;
      if (!mat) return err("NOT_FOUND", `找不到包材 ${need.materialCode}`);
      if (Number(mat.on_hand_qty) < need.quantityNeeded) {
        return err(
          "INSUFFICIENT_STOCK",
          `包材 ${need.materialCode} 不足：可用 ${mat.on_hand_qty}，需要 ${need.quantityNeeded}`,
        );
      }
      materialsResolved.push({ need, mat });
    }

    const coffeeCost = resolvedRoastedInputs.reduce(
      (sum, item) => sum + item.quantityGrams * item.unitCostPerGramMinor, 0,
    );
    let materialCost = 0;
    for (const { need, mat } of materialsResolved) {
      materialCost += Math.round(
        need.quantityNeeded * Number(mat.unit_cost_minor),
      );
    }
    const totalCost = coffeeCost + materialCost;
    const goodGrams = input.goodBags * Number(bom.net_weight_grams);
    const unit = allocateUnitCostToGoodOutput({
      totalCostMinor: totalCost,
      goodOutputGrams: goodGrams,
    });
    if (!unit.ok) return unit;

    const now = new Date().toISOString();
    const runId = crypto.randomUUID();
    const code = `PR-PACK-${Date.now().toString(36).toUpperCase()}`;

    db.prepare(
      `INSERT INTO production_runs
       (id, owner_id, run_type, status, recipe_version_id, packaging_bom_id, code, title,
        target_bags, loss_grams, loss_reason, currency_code, idempotency_key, is_demo, created_at, updated_at)
       VALUES (?, ?, 'packaging', 'draft', ?, ?, ?, ?, ?, ?, ?, 'CNY', ?, ?, ?, ?)`,
    ).run(
      runId,
      ownerId,
      String(bom.recipe_version_id),
      input.packagingBomId,
      code,
      input.title,
      input.targetBags,
      lossGrams,
      input.lossReason ?? null,
      input.idempotencyKey,
      input.isDemo ? 1 : 0,
      now,
      now,
    );

    let lineNo = 1;
    for (const item of resolvedRoastedInputs) {
      const roastedDeduction = db.prepare(
        `UPDATE roasted_lots
         SET on_hand_grams = on_hand_grams - ?, updated_at = ?
         WHERE id = ? AND owner_id = ? AND on_hand_grams >= ?`,
      ).run(item.quantityGrams, now, item.roastedLotId, ownerId, item.quantityGrams);
      if (Number(roastedDeduction.changes) !== 1) {
        return err("INSUFFICIENT_STOCK", `熟豆批次 ${item.lot.lot_code} 库存已变化，请刷新后重试`);
      }
      db.prepare(
        `INSERT INTO production_inputs
         (id, production_run_id, line_no, input_kind, display_name, roasted_lot_id,
          quantity_grams, unit_cost_minor, currency_code)
         VALUES (?, ?, ?, 'roasted_lot', ?, ?, ?, ?, 'CNY')`,
      ).run(crypto.randomUUID(), runId, lineNo++, `散豆 · ${item.lot.lot_code}`,
        item.roastedLotId, item.quantityGrams, item.unitCostPerGramMinor);
    }
    for (const { need, mat } of materialsResolved) {
      const materialDeduction = db.prepare(
        `UPDATE packaging_materials
         SET on_hand_qty = on_hand_qty - ?, updated_at = ?
         WHERE id = ? AND owner_id = ? AND on_hand_qty >= ?`,
      ).run(need.quantityNeeded, now, String(mat.id), ownerId, need.quantityNeeded);
      if (Number(materialDeduction.changes) !== 1) {
        return err("INSUFFICIENT_STOCK", `包材 ${need.materialCode} 库存已变化，请刷新后重试`);
      }
      db.prepare(
        `INSERT INTO production_inputs
         (id, production_run_id, line_no, input_kind, display_name, packaging_material_id,
          quantity_count, unit_cost_minor, currency_code)
         VALUES (?, ?, ?, 'packaging_material', ?, ?, ?, ?, 'CNY')`,
      ).run(
        crypto.randomUUID(),
        runId,
        lineNo++,
        String(mat.name),
        String(mat.id),
        need.quantityNeeded,
        Number(mat.unit_cost_minor),
      );
    }

    const finishedId = crypto.randomUUID();
    const finishedCode = `FG-${Date.now().toString(36).toUpperCase()}`;
    const unitPerBag = Math.round(totalCost / input.goodBags);
    db.prepare(
      `INSERT INTO finished_lots
       (id, owner_id, sku_id, lot_code, quality_status, on_hand_bags,
        pending_bags, released_bags, rejected_bags, quarantined_bags, reserved_bags,
        unit_cost_per_bag_minor, currency_code, production_run_id, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'pending', ?, ?, 0, 0, 0, 0, ?, 'CNY', ?, ?, ?, ?)`,
    ).run(
      finishedId,
      ownerId,
      String(bom.sku_id),
      finishedCode,
      input.goodBags,
      input.goodBags,
      unitPerBag,
      runId,
      input.isDemo ? 1 : 0,
      now,
      now,
    );

    db.prepare(
      `INSERT INTO production_outputs
       (id, production_run_id, line_no, output_kind, display_name, finished_lot_id,
        quantity_bags, quantity_grams, unit_cost_minor, currency_code)
       VALUES (?, ?, 1, 'finished_goods', ?, ?, ?, ?, ?, 'CNY')`,
    ).run(
      crypto.randomUUID(),
      runId,
      finishedCode,
      finishedId,
      input.goodBags,
      goodGrams,
      unitPerBag,
    );

    db.prepare(
      `INSERT INTO cost_entries
       (id, owner_id, production_run_id, kind, amount_minor, currency_code, notes, created_at)
       VALUES (?, ?, ?, 'roast_coffee', ?, 'CNY', '散豆成本（含单独登记的损耗克）', ?)`,
    ).run(crypto.randomUUID(), ownerId, runId, coffeeCost, now);
    db.prepare(
      `INSERT INTO cost_entries
       (id, owner_id, production_run_id, kind, amount_minor, currency_code, notes, created_at)
       VALUES (?, ?, ?, 'packaging_material', ?, 'CNY', '包材成本', ?)`,
    ).run(crypto.randomUUID(), ownerId, runId, materialCost, now);

    db.prepare(
      `UPDATE production_runs
       SET status = 'completed', actual_good_bags = ?, actual_good_output_grams = ?,
           total_cost_minor = ?, unit_cost_minor = ?, completed_at = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      input.goodBags,
      goodGrams,
      totalCost,
      unit.value.unitCostPerGramMinor,
      now,
      now,
      runId,
    );

    writeAudit(db, "production.packaging", "production_run", runId, {
      finishedId,
      goodBags: input.goodBags,
      lossGrams,
      roastedInputs: resolvedRoastedInputs.map((item) => ({
        roastedLotId: item.roastedLotId,
        lotCode: String(item.lot.lot_code),
        quantityGrams: item.quantityGrams,
        unitCostPerGramMinor: item.unitCostPerGramMinor,
      })),
    });

    const detail = getRunDetail(db, runId, ownerId);
    if (!detail) throw new Error("missing");
    return ok(detail);
  });
}

export function listPackagingBoms(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): Array<{
  id: string;
  skuCode: string;
  skuName: string;
  netWeightGrams: number;
  labelVersion: string | null;
  allowedLossBps: number;
  recipeVersionLabel: string;
}> {
  const rows = db
    .prepare(
      `SELECT b.*, s.code AS sku_code, s.name AS sku_name, v.version_label
       FROM packaging_boms b
       JOIN skus s ON s.id = b.sku_id
       JOIN recipe_versions v ON v.id = b.recipe_version_id
       WHERE b.owner_id = ?
       ORDER BY b.created_at DESC`,
    )
    .all(ownerId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    skuCode: String(r.sku_code),
    skuName: String(r.sku_name),
    netWeightGrams: Number(r.net_weight_grams),
    labelVersion: (r.label_version as string | null) ?? null,
    allowedLossBps: Number(r.allowed_loss_bps),
    recipeVersionLabel: String(r.version_label),
  }));
}

export function listFinishedLots(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): Array<{
  id: string;
  lotCode: string;
  skuCode: string;
  skuName: string;
  onHandBags: number;
  qualityStatus: string;
  isDemo: boolean;
}> {
  const rows = db
    .prepare(
      `SELECT f.*, s.code AS sku_code, s.name AS sku_name
       FROM finished_lots f
       JOIN skus s ON s.id = f.sku_id
       WHERE f.owner_id = ?
       ORDER BY f.created_at DESC`,
    )
    .all(ownerId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    lotCode: String(r.lot_code),
    skuCode: String(r.sku_code),
    skuName: String(r.sku_name),
    onHandBags: Number(r.on_hand_bags),
    qualityStatus: String(r.quality_status),
    isDemo: Boolean(r.is_demo),
  }));
}

export function listPackagingMaterials(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): Array<{
  id: string;
  code: string;
  name: string;
  onHandQty: number;
  unit: string;
  isDemo: boolean;
}> {
  const rows = db
    .prepare(
      `SELECT * FROM packaging_materials WHERE owner_id = ? ORDER BY code`,
    )
    .all(ownerId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    code: String(r.code),
    name: String(r.name),
    onHandQty: Number(r.on_hand_qty),
    unit: String(r.unit),
    isDemo: Boolean(r.is_demo),
  }));
}

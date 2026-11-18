import type { DatabaseSync } from "node:sqlite";
import type {
  RoastBatch,
  RoastBatchEvent,
  RoastBatchInput,
  RoastedLot,
  RoasterMachine,
} from "@/domain/catalog";
import {
  assertTransition,
  calculateNetIssuedGrams,
  evaluateCompleteness,
  nextBatchCode,
  validateActualInputGrams,
  validateDropNotAboveActual,
  validateFinishMassBalance,
  validateReturnGrams,
  validateReturnPreservesActualInput,
  type RoastBatchEventType,
  type RoastBatchStatus,
} from "@/domain/roast-batch";
import { err, ok, type Result } from "@/domain/result";
import { withTransaction } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";
import { invalidateSnapshotsForBatch } from "@/services/analysis-snapshot-store";
import {
  issueReleasedStockInTx,
  returnReleasedStockInTx,
} from "./inventory-service";
import {
  mapRoastBatch,
  mapRoastBatchEvent,
  mapRoastBatchInput,
  mapRoastedLot,
  mapRoasterMachine,
} from "./mappers";

function nowIso() {
  return new Date().toISOString();
}

function writeAudit(
  db: DatabaseSync,
  ownerId: string,
  action: string,
  entityType: string,
  entityId: string,
  details?: unknown,
) {
  db.prepare(
    `INSERT INTO audit_logs (id, owner_id, action, entity_type, entity_id, details_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    crypto.randomUUID(),
    ownerId,
    action,
    entityType,
    entityId,
    details === undefined ? null : JSON.stringify(details),
    nowIso(),
  );
}

export function ensureDefaultMachine(
  db: DatabaseSync,
  ownerId = LOCAL_OWNER_ID,
): RoasterMachine {
  const existing = db
    .prepare(
      `SELECT * FROM roaster_machines WHERE owner_id = ? ORDER BY created_at ASC LIMIT 1`,
    )
    .get(ownerId) as Record<string, unknown> | undefined;
  if (existing) return mapRoasterMachine(existing);

  const id = crypto.randomUUID();
  const now = nowIso();
  db.prepare(
    `INSERT INTO roaster_machines
     (id, owner_id, name, capacity_grams, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, ownerId, "1号机", 12000, "默认烘焙机（本地种子）", now, now);
  return mapRoasterMachine(
    db.prepare(`SELECT * FROM roaster_machines WHERE id = ?`).get(id) as Record<
      string,
      unknown
    >,
  );
}

export function listMachines(
  db: DatabaseSync,
  ownerId = LOCAL_OWNER_ID,
): RoasterMachine[] {
  ensureDefaultMachine(db, ownerId);
  return (
    db
      .prepare(
        `SELECT * FROM roaster_machines WHERE owner_id = ? ORDER BY name ASC`,
      )
      .all(ownerId) as Record<string, unknown>[]
  ).map(mapRoasterMachine);
}

function allocateBatchCode(db: DatabaseSync, ownerId: string, date = new Date()) {
  const prefix = nextBatchCode(date, 0).slice(0, -3);
  const row = db
    .prepare(
      `SELECT COUNT(*) AS c FROM roast_batches
       WHERE owner_id = ? AND batch_code LIKE ?`,
    )
    .get(ownerId, `${prefix}%`) as { c: number };
  return nextBatchCode(date, Number(row.c) + 1);
}

function getBatchRow(
  db: DatabaseSync,
  batchId: string,
  ownerId: string,
): Result<RoastBatch> {
  const row = db
    .prepare(`SELECT * FROM roast_batches WHERE id = ? AND owner_id = ?`)
    .get(batchId, ownerId) as Record<string, unknown> | undefined;
  if (!row) return err("NOT_FOUND", "找不到烘焙批次");
  return ok(mapRoastBatch(row));
}

function listInputs(
  db: DatabaseSync,
  batchId: string,
): RoastBatchInput[] {
  return (
    db
      .prepare(
        `SELECT * FROM roast_batch_inputs WHERE roast_batch_id = ? ORDER BY line_no ASC`,
      )
      .all(batchId) as Record<string, unknown>[]
  ).map(mapRoastBatchInput);
}

function listEvents(
  db: DatabaseSync,
  batchId: string,
): RoastBatchEvent[] {
  return (
    db
      .prepare(
        `SELECT * FROM roast_batch_events WHERE roast_batch_id = ? ORDER BY occurred_at ASC, created_at ASC`,
      )
      .all(batchId) as Record<string, unknown>[]
  ).map(mapRoastBatchEvent);
}

export type RoastBatchDetail = {
  batch: RoastBatch;
  inputs: RoastBatchInput[];
  events: RoastBatchEvent[];
  roastedLot: RoastedLot | null;
  netIssuedGrams: number;
  completeness: { complete: boolean; missing: string[] };
};

function buildDetail(
  db: DatabaseSync,
  batch: RoastBatch,
): Result<RoastBatchDetail> {
  const inputs = listInputs(db, batch.id);
  const events = listEvents(db, batch.id);
  const issued = inputs.reduce((s, i) => s + i.issuedGrams, 0);
  const returned = inputs.reduce((s, i) => s + i.returnedGrams, 0);
  const net = calculateNetIssuedGrams(issued, returned);
  if (!net.ok) return net;

  const completeness = evaluateCompleteness({
    hasInputs: inputs.length > 0,
    actualInputGrams: batch.actualInputGrams,
    dropOutputGrams: batch.dropOutputGrams,
    hasChargeEvent: events.some((e) => e.eventType === "charge"),
    hasDropEvent: events.some((e) => e.eventType === "drop"),
  });
  if (!completeness.ok) return completeness;

  let roastedLot: RoastedLot | null = null;
  if (batch.roastedLotId) {
    const row = db
      .prepare(`SELECT * FROM roasted_lots WHERE id = ?`)
      .get(batch.roastedLotId) as Record<string, unknown> | undefined;
    if (row) roastedLot = mapRoastedLot(row);
  }

  return ok({
    batch,
    inputs,
    events,
    roastedLot,
    netIssuedGrams: net.value,
    completeness: completeness.value,
  });
}

export function getRoastBatchDetail(
  db: DatabaseSync,
  batchId: string,
  ownerId = LOCAL_OWNER_ID,
): Result<RoastBatchDetail> {
  const batch = getBatchRow(db, batchId, ownerId);
  if (!batch.ok) return batch;
  return buildDetail(db, batch.value);
}

export function listRoastBatches(
  db: DatabaseSync,
  ownerId = LOCAL_OWNER_ID,
): RoastBatch[] {
  const rows =
    (db
      .prepare(
        `SELECT * FROM roast_batches WHERE owner_id = ? ORDER BY created_at DESC`,
      )
      .all(ownerId) as Record<string, unknown>[] | undefined) ?? [];
  return rows.map(mapRoastBatch);
}

export function createRoastBatchDraft(
  db: DatabaseSync,
  input: {
    machineId?: string | null;
    operatorName?: string | null;
    plannedInputGrams: number;
    targetNotes?: string | null;
    lines: Array<{
      greenBeanLotId: string;
      locationId: string;
      plannedGrams: number;
    }>;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<RoastBatchDetail> {
  return withTransaction(db, () => {
    if (!input.lines.length) {
      return err("INVALID_INPUT", "至少选择一个生豆 Lot");
    }
    if (
      !Number.isInteger(input.plannedInputGrams) ||
      input.plannedInputGrams <= 0
    ) {
      return err("INVALID_INPUT", "计划投豆量必须为正整数克");
    }
    for (const line of input.lines) {
      if (!Number.isInteger(line.plannedGrams) || line.plannedGrams <= 0) {
        return err("INVALID_INPUT", "计划领料量必须为正整数克");
      }
      const lot = db
        .prepare(`SELECT id FROM green_bean_lots WHERE id = ? AND owner_id = ?`)
        .get(line.greenBeanLotId, ownerId);
      if (!lot) return err("NOT_FOUND", "找不到生豆 Lot");
      const loc = db
        .prepare(`SELECT id FROM locations WHERE id = ? AND owner_id = ?`)
        .get(line.locationId, ownerId);
      if (!loc) return err("NOT_FOUND", "找不到仓位");
    }

    ensureDefaultMachine(db, ownerId);
    const machineId =
      input.machineId ??
      (
        db
          .prepare(
            `SELECT id FROM roaster_machines WHERE owner_id = ? ORDER BY created_at ASC LIMIT 1`,
          )
          .get(ownerId) as { id: string }
      ).id;

    const id = crypto.randomUUID();
    const now = nowIso();
    const batchCode = allocateBatchCode(db, ownerId);
    db.prepare(
      `INSERT INTO roast_batches
       (id, owner_id, batch_code, status, machine_id, operator_name,
        planned_input_grams, actual_input_grams, drop_output_grams, output_measure_point,
        target_notes, cancel_reason, roasted_lot_id, created_at, updated_at)
       VALUES (?, ?, ?, 'draft', ?, ?, ?, NULL, NULL, NULL, ?, NULL, NULL, ?, ?)`,
    ).run(
      id,
      ownerId,
      batchCode,
      machineId,
      input.operatorName ?? null,
      input.plannedInputGrams,
      input.targetNotes ?? null,
      now,
      now,
    );

    input.lines.forEach((line, index) => {
      db.prepare(
        `INSERT INTO roast_batch_inputs
         (id, roast_batch_id, line_no, green_bean_lot_id, location_id,
          planned_grams, issued_grams, returned_grams, issue_document_id)
         VALUES (?, ?, ?, ?, ?, ?, 0, 0, NULL)`,
      ).run(
        crypto.randomUUID(),
        id,
        index + 1,
        line.greenBeanLotId,
        line.locationId,
        line.plannedGrams,
      );
    });

    writeAudit(db, ownerId, "roast_batch_create", "roast_batch", id, {
      batchCode,
    });

    return getRoastBatchDetail(db, id, ownerId);
  });
}

/** 确认领料：过账 issue_out，draft → ready。草稿计划不改余额。 */
export function confirmRoastIssue(
  db: DatabaseSync,
  input: { batchId: string; idempotencyKey: string },
  ownerId = LOCAL_OWNER_ID,
): Result<RoastBatchDetail> {
  return withTransaction(db, () => {
    const batchResult = getBatchRow(db, input.batchId, ownerId);
    if (!batchResult.ok) return batchResult;
    const batch = batchResult.value;

    if (batch.status === "ready" || batch.status === "roasting") {
      const detail = buildDetail(db, batch);
      if (!detail.ok) return detail;
      const already = detail.value.inputs.every(
        (i) => i.issuedGrams > 0 && i.issueDocumentId,
      );
      if (already) {
        return ok(detail.value, ["幂等：领料已确认"]);
      }
    }

    const transition = assertTransition(batch.status, "ready");
    if (!transition.ok) return transition;

    const inputs = listInputs(db, batch.id);
    if (!inputs.length) {
      return err("INVALID_INPUT", "无投入行，无法确认领料");
    }

    for (const line of inputs) {
      if (line.issuedGrams > 0) continue;
      const issued = issueReleasedStockInTx(
        db,
        {
          greenBeanLotId: line.greenBeanLotId,
          locationId: line.locationId,
          quantityGrams: line.plannedGrams,
          idempotencyKey: `${input.idempotencyKey}:line:${line.lineNo}`,
          notes: `烘焙领料 ${batch.batchCode} #${line.lineNo}`,
        },
        ownerId,
      );
      if (!issued.ok) return issued;
      db.prepare(
        `UPDATE roast_batch_inputs
         SET issued_grams = ?, issue_document_id = ?
         WHERE id = ?`,
      ).run(line.plannedGrams, issued.value.document.id, line.id);
    }

    const now = nowIso();
    db.prepare(
      `UPDATE roast_batches SET status = 'ready', updated_at = ? WHERE id = ?`,
    ).run(now, batch.id);

    writeAudit(db, ownerId, "roast_issue_confirm", "roast_batch", batch.id, {
      idempotencyKey: input.idempotencyKey,
    });

    return getRoastBatchDetail(db, batch.id, ownerId);
  });
}

export function startRoasting(
  db: DatabaseSync,
  batchId: string,
  ownerId = LOCAL_OWNER_ID,
): Result<RoastBatchDetail> {
  return withTransaction(db, () => {
    const batchResult = getBatchRow(db, batchId, ownerId);
    if (!batchResult.ok) return batchResult;
    const batch = batchResult.value;
    if (batch.status === "roasting") {
      return getRoastBatchDetail(db, batchId, ownerId);
    }
    const transition = assertTransition(batch.status, "roasting");
    if (!transition.ok) return transition;
    db.prepare(
      `UPDATE roast_batches SET status = 'roasting', updated_at = ? WHERE id = ?`,
    ).run(nowIso(), batchId);
    writeAudit(db, ownerId, "roast_start", "roast_batch", batchId);
    return getRoastBatchDetail(db, batchId, ownerId);
  });
}

export function returnRoastMaterial(
  db: DatabaseSync,
  input: {
    batchId: string;
    inputLineId: string;
    quantityGrams: number;
    idempotencyKey: string;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<RoastBatchDetail> {
  if (!input.idempotencyKey.trim()) {
    return err("INVALID_INPUT", "退料幂等键不能为空");
  }

  return withTransaction(db, () => {
    // P0-6：幂等命中须在累加 returned_grams 之前短路，并在同一事务内判断
    const existingReturn = db
      .prepare(
        `SELECT id FROM inventory_documents
         WHERE owner_id = ? AND idempotency_key = ?`,
      )
      .get(ownerId, input.idempotencyKey) as { id: string } | undefined;
    if (existingReturn) {
      const detail = getRoastBatchDetail(db, input.batchId, ownerId);
      if (!detail.ok) return detail;
      return ok(detail.value, ["幂等：退料已处理"]);
    }

    const batchResult = getBatchRow(db, input.batchId, ownerId);
    if (!batchResult.ok) return batchResult;
    const batch = batchResult.value;
    if (batch.status === "completed" || batch.status === "cancelled") {
      return err("CONFLICT", "已完成或已取消的批次不能退料");
    }

    const lineRow = db
      .prepare(
        `SELECT * FROM roast_batch_inputs WHERE id = ? AND roast_batch_id = ?`,
      )
      .get(input.inputLineId, input.batchId) as
      | Record<string, unknown>
      | undefined;
    if (!lineRow) return err("NOT_FOUND", "找不到投入行");
    const line = mapRoastBatchInput(lineRow);
    if (!line.issueDocumentId) {
      return err("INVALID_INPUT", "尚未领料，无法退料");
    }

    const valid = validateReturnGrams(
      input.quantityGrams,
      line.issuedGrams,
      line.returnedGrams,
    );
    if (!valid.ok) return valid;

    const allInputs = listInputs(db, batch.id);
    const issuedTotal = allInputs.reduce((s, i) => s + i.issuedGrams, 0);
    const returnedTotal = allInputs.reduce((s, i) => s + i.returnedGrams, 0);
    const againstActual = validateReturnPreservesActualInput(
      input.quantityGrams,
      issuedTotal,
      returnedTotal,
      batch.actualInputGrams,
    );
    if (!againstActual.ok) return againstActual;

    const returned = returnReleasedStockInTx(
      db,
      {
        greenBeanLotId: line.greenBeanLotId,
        locationId: line.locationId,
        quantityGrams: input.quantityGrams,
        idempotencyKey: input.idempotencyKey,
        referenceDocumentId: line.issueDocumentId,
        notes: `烘焙退料 ${batch.batchCode}`,
      },
      ownerId,
    );
    if (!returned.ok) return returned;

    db.prepare(
      `UPDATE roast_batch_inputs SET returned_grams = ? WHERE id = ?`,
    ).run(line.returnedGrams + input.quantityGrams, line.id);

    writeAudit(db, ownerId, "roast_return", "roast_batch", batch.id, {
      quantityGrams: input.quantityGrams,
      inputLineId: line.id,
    });

    return getRoastBatchDetail(db, batch.id, ownerId);
  });
}

export function recordRoastEvent(
  db: DatabaseSync,
  input: {
    batchId: string;
    eventType: RoastBatchEventType;
    occurredAt?: string;
    notes?: string | null;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<RoastBatchDetail> {
  return withTransaction(db, () => {
    const batchResult = getBatchRow(db, input.batchId, ownerId);
    if (!batchResult.ok) return batchResult;
    const batch = batchResult.value;
    if (batch.status !== "roasting" && batch.status !== "awaiting_review") {
      return err("CONFLICT", "仅烘焙中或待补全状态可记录事件");
    }

    const id = crypto.randomUUID();
    const now = nowIso();
    db.prepare(
      `INSERT INTO roast_batch_events
       (id, roast_batch_id, event_type, occurred_at, source, notes, created_at)
       VALUES (?, ?, ?, ?, 'manual', ?, ?)`,
    ).run(
      id,
      batch.id,
      input.eventType,
      input.occurredAt ?? now,
      input.notes ?? null,
      now,
    );

    writeAudit(db, ownerId, "roast_event", "roast_batch", batch.id, {
      eventType: input.eventType,
    });
    invalidateSnapshotsForBatch(db, batch.id, ["events_revised"], ownerId);

    return getRoastBatchDetail(db, batch.id, ownerId);
  });
}

export function updateRoastWeights(
  db: DatabaseSync,
  input: {
    batchId: string;
    actualInputGrams: number;
    dropOutputGrams: number;
    outputMeasurePoint?: string | null;
    lossReason?: string | null;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<RoastBatchDetail> {
  return withTransaction(db, () => {
    const batchResult = getBatchRow(db, input.batchId, ownerId);
    if (!batchResult.ok) return batchResult;
    const batch = batchResult.value;
    if (
      batch.status !== "roasting" &&
      batch.status !== "awaiting_review" &&
      batch.status !== "ready"
    ) {
      return err("CONFLICT", "当前状态不允许更新实际重量");
    }

    const inputs = listInputs(db, batch.id);
    const issued = inputs.reduce((s, i) => s + i.issuedGrams, 0);
    const returned = inputs.reduce((s, i) => s + i.returnedGrams, 0);
    const net = calculateNetIssuedGrams(issued, returned);
    if (!net.ok) return net;

    const actualOk = validateActualInputGrams(
      input.actualInputGrams,
      net.value,
    );
    if (!actualOk.ok) return actualOk;

    if (
      !Number.isInteger(input.dropOutputGrams) ||
      input.dropOutputGrams < 0
    ) {
      return err("INVALID_INPUT", "下豆重量须为非负整数克");
    }

    const dropOk = validateDropNotAboveActual(
      input.actualInputGrams,
      input.dropOutputGrams,
    );
    if (!dropOk.ok) return dropOk;

    const lossGrams = input.actualInputGrams - input.dropOutputGrams;
    if (lossGrams > 0 && !input.lossReason?.trim()) {
      return err("INVALID_INPUT", "有烘焙损耗时须填写损耗原因");
    }

    db.prepare(
      `UPDATE roast_batches
       SET actual_input_grams = ?, drop_output_grams = ?, loss_grams = ?, loss_reason = ?,
           output_measure_point = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      input.actualInputGrams,
      input.dropOutputGrams,
      lossGrams,
      lossGrams > 0 ? (input.lossReason?.trim() ?? null) : null,
      input.outputMeasurePoint ?? "drop_hot",
      nowIso(),
      batch.id,
    );

    writeAudit(db, ownerId, "roast_weights", "roast_batch", batch.id, input);
    return getRoastBatchDetail(db, batch.id, ownerId);
  });
}

function ensureRoastedLot(
  db: DatabaseSync,
  batch: RoastBatch,
  ownerId: string,
): Result<RoastedLot> {
  if (batch.roastedLotId) {
    const row = db
      .prepare(`SELECT * FROM roasted_lots WHERE id = ?`)
      .get(batch.roastedLotId) as Record<string, unknown> | undefined;
    if (row) return ok(mapRoastedLot(row));
  }
  if (batch.dropOutputGrams === null) {
    return err("INVALID_INPUT", "无下豆重量，无法生成熟豆批次");
  }
  const id = crypto.randomUUID();
  const now = nowIso();
  const lotCode = `RL-${batch.batchCode.replace(/^RB-/, "")}`;
  db.prepare(
    `INSERT INTO roasted_lots
     (id, owner_id, roast_batch_id, lot_code, quality_status, on_hand_grams, measure_point, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
  ).run(
    id,
    ownerId,
    batch.id,
    lotCode,
    batch.dropOutputGrams,
    batch.outputMeasurePoint ?? "drop_hot",
    now,
    now,
  );
  db.prepare(
    `UPDATE roast_batches SET roasted_lot_id = ?, updated_at = ? WHERE id = ?`,
  ).run(id, now, batch.id);
  return ok(
    mapRoastedLot(
      db.prepare(`SELECT * FROM roasted_lots WHERE id = ?`).get(id) as Record<
        string,
        unknown
      >,
    ),
  );
}

/** 结束烘焙：完整 → completed + 熟豆批次；否则 → awaiting_review */
export function finishRoastBatch(
  db: DatabaseSync,
  batchId: string,
  ownerId = LOCAL_OWNER_ID,
): Result<RoastBatchDetail> {
  return withTransaction(db, () => {
    const batchResult = getBatchRow(db, batchId, ownerId);
    if (!batchResult.ok) return batchResult;
    const batch = batchResult.value;

    if (batch.status === "completed") {
      return getRoastBatchDetail(db, batchId, ownerId);
    }

    if (batch.status === "roasting") {
      // fall through
    } else if (batch.status === "awaiting_review") {
      // allow re-finish after补全
    } else {
      const t = assertTransition(batch.status, "awaiting_review");
      if (!t.ok) return t;
    }

    const detail = buildDetail(db, batch);
    if (!detail.ok) return detail;

    const now = nowIso();
    if (detail.value.completeness.complete) {
      const mass = validateFinishMassBalance({
        netIssuedGrams: detail.value.netIssuedGrams,
        actualInputGrams: batch.actualInputGrams!,
        dropOutputGrams: batch.dropOutputGrams!,
        lossReason: batch.lossReason,
      });
      if (!mass.ok) return mass;

      if (batch.status === "roasting") {
        const t = assertTransition("roasting", "completed");
        if (!t.ok) return t;
      } else if (batch.status === "awaiting_review") {
        const t = assertTransition("awaiting_review", "completed");
        if (!t.ok) return t;
      }
      const lot = ensureRoastedLot(db, batch, ownerId);
      if (!lot.ok) return lot;
      db.prepare(
        `UPDATE roast_batches
         SET status = 'completed', roasted_lot_id = ?, loss_grams = ?, updated_at = ?
         WHERE id = ?`,
      ).run(lot.value.id, mass.value.lossGrams, now, batch.id);
      writeAudit(db, ownerId, "roast_complete", "roast_batch", batch.id, {
        lossGrams: mass.value.lossGrams,
      });
    } else {
      const target: RoastBatchStatus = "awaiting_review";
      if (batch.status !== "awaiting_review") {
        const t = assertTransition(batch.status, target);
        if (!t.ok) return t;
      }
      db.prepare(
        `UPDATE roast_batches SET status = 'awaiting_review', updated_at = ? WHERE id = ?`,
      ).run(now, batch.id);
      writeAudit(db, ownerId, "roast_awaiting_review", "roast_batch", batch.id, {
        missing: detail.value.completeness.missing,
      });
    }

    return getRoastBatchDetail(db, batchId, ownerId);
  });
}

/** 取消：净领料须为 0（已全部退料） */
export function cancelRoastBatch(
  db: DatabaseSync,
  input: { batchId: string; reason?: string | null },
  ownerId = LOCAL_OWNER_ID,
): Result<RoastBatchDetail> {
  return withTransaction(db, () => {
    const batchResult = getBatchRow(db, input.batchId, ownerId);
    if (!batchResult.ok) return batchResult;
    const batch = batchResult.value;
    const transition = assertTransition(batch.status, "cancelled");
    if (!transition.ok) return transition;

    const inputs = listInputs(db, batch.id);
    const issued = inputs.reduce((s, i) => s + i.issuedGrams, 0);
    const returned = inputs.reduce((s, i) => s + i.returnedGrams, 0);
    const net = calculateNetIssuedGrams(issued, returned);
    if (!net.ok) return net;
    if (net.value > 0) {
      return err(
        "CONFLICT",
        "取消前须退回全部未消耗领料（净领料须为 0）",
        { netIssuedGrams: net.value },
      );
    }

    db.prepare(
      `UPDATE roast_batches
       SET status = 'cancelled', cancel_reason = ?, updated_at = ?
       WHERE id = ?`,
    ).run(input.reason ?? null, nowIso(), batch.id);
    writeAudit(db, ownerId, "roast_cancel", "roast_batch", batch.id, {
      reason: input.reason,
    });
    return getRoastBatchDetail(db, batch.id, ownerId);
  });
}

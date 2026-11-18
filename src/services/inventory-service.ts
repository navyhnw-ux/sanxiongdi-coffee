import type { DatabaseSync } from "node:sqlite";
import type {
  InventoryBalance,
  InventoryDocument,
  InventoryDocumentLine,
  InventoryMovement,
} from "@/domain/catalog";
import type { QualityStatus } from "@/domain/types";
import {
  applyBalanceMutation,
  emptyBalanceProjection,
} from "@/domain/inventory-posting";
import { validateReturnAgainstIssueDocument } from "@/domain/return-against-issue";
import { err, ok, type Result } from "@/domain/result";
import { withTransaction } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";
import {
  mapBalance,
  mapDocument,
  mapDocumentLine,
  mapMovement,
} from "./mappers";

let lastNowMs = 0;
function nowIso() {
  // 保证同进程内流水时间严格递增，便于按时间重建余额
  const current = Date.now();
  lastNowMs = current <= lastNowMs ? lastNowMs + 1 : current;
  return new Date(lastNowMs).toISOString();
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

function getOrCreateBalanceForUpdate(
  db: DatabaseSync,
  ownerId: string,
  lotId: string,
  locationId: string,
): InventoryBalance {
  const existing = db
    .prepare(
      `SELECT * FROM inventory_balances
       WHERE owner_id = ? AND green_bean_lot_id = ? AND location_id = ?`,
    )
    .get(ownerId, lotId, locationId) as Record<string, unknown> | undefined;

  if (existing) {
    // SQLite 无 SELECT FOR UPDATE；BEGIN IMMEDIATE + 行重读保证同连接串行
    return mapBalance(existing);
  }

  const id = crypto.randomUUID();
  const now = nowIso();
  const empty = emptyBalanceProjection();
  db.prepare(
    `INSERT INTO inventory_balances
     (id, owner_id, green_bean_lot_id, location_id, on_hand_grams, released_qty,
      pending_qty, quarantined_qty, rejected_qty, reserved_qty, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    ownerId,
    lotId,
    locationId,
    empty.onHandGrams,
    empty.releasedQty,
    empty.pendingQty,
    empty.quarantinedQty,
    empty.rejectedQty,
    empty.reservedQty,
    now,
  );
  return {
    id,
    ownerId,
    greenBeanLotId: lotId,
    locationId,
    ...empty,
    updatedAt: now,
  };
}

function persistBalance(
  db: DatabaseSync,
  balance: InventoryBalance,
  projection: ReturnType<typeof emptyBalanceProjection>,
) {
  const now = nowIso();
  db.prepare(
    `UPDATE inventory_balances
     SET on_hand_grams = ?, released_qty = ?, pending_qty = ?, quarantined_qty = ?,
         rejected_qty = ?, reserved_qty = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    projection.onHandGrams,
    projection.releasedQty,
    projection.pendingQty,
    projection.quarantinedQty,
    projection.rejectedQty,
    projection.reservedQty,
    now,
    balance.id,
  );
}

export type ReceiptLineInput = {
  greenBeanLotId: string;
  locationId: string;
  quantityGrams: number;
  qualityStatus: QualityStatus;
  unitCostPerGramMinor?: number | null;
  currencyCode?: string;
};

export function createGoodsReceiptDraft(
  db: DatabaseSync,
  input: {
    idempotencyKey: string;
    notes?: string | null;
    lines: ReceiptLineInput[];
  },
  ownerId = LOCAL_OWNER_ID,
): Result<{ document: InventoryDocument; lines: InventoryDocumentLine[] }> {
  if (!input.idempotencyKey.trim()) {
    return err("INVALID_INPUT", "幂等键不能为空");
  }
  if (!input.lines.length) {
    return err("INVALID_INPUT", "入库单至少一行");
  }

  return withTransaction(db, () => {
    const existing = db
      .prepare(
        `SELECT * FROM inventory_documents WHERE owner_id = ? AND idempotency_key = ?`,
      )
      .get(ownerId, input.idempotencyKey) as Record<string, unknown> | undefined;
    if (existing) {
      const document = mapDocument(existing);
      const lines = (
        db
          .prepare(
            `SELECT * FROM inventory_document_lines WHERE document_id = ? ORDER BY line_no`,
          )
          .all(document.id) as Record<string, unknown>[]
      ).map(mapDocumentLine);
      return ok({ document, lines }, ["幂等：返回已存在单据"]);
    }

    for (const [index, line] of input.lines.entries()) {
      if (!Number.isInteger(line.quantityGrams) || line.quantityGrams <= 0) {
        return err("INVALID_INPUT", `第 ${index + 1} 行数量必须为正整数克`);
      }
      const lot = db
        .prepare(
          `SELECT id FROM green_bean_lots WHERE id = ? AND owner_id = ?`,
        )
        .get(line.greenBeanLotId, ownerId);
      if (!lot) return err("NOT_FOUND", `第 ${index + 1} 行 Lot 不存在`);
      const location = db
        .prepare(`SELECT id FROM locations WHERE id = ? AND owner_id = ?`)
        .get(line.locationId, ownerId);
      if (!location) return err("NOT_FOUND", `第 ${index + 1} 行仓位不存在`);
    }

    const documentId = crypto.randomUUID();
    const now = nowIso();
    db.prepare(
      `INSERT INTO inventory_documents
       (id, owner_id, document_type, status, idempotency_key, reference_document_id, notes, posted_at, created_at, updated_at)
       VALUES (?, ?, 'goods_receipt', 'draft', ?, NULL, ?, NULL, ?, ?)`,
    ).run(
      documentId,
      ownerId,
      input.idempotencyKey,
      input.notes?.trim() || null,
      now,
      now,
    );

    const lines: InventoryDocumentLine[] = [];
    for (const [index, line] of input.lines.entries()) {
      const lineId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO inventory_document_lines
         (id, document_id, line_no, green_bean_lot_id, location_id, quantity_grams,
          quality_status, unit_cost_per_gram_minor, currency_code)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        lineId,
        documentId,
        index + 1,
        line.greenBeanLotId,
        line.locationId,
        line.quantityGrams,
        line.qualityStatus,
        line.unitCostPerGramMinor ?? null,
        line.currencyCode ?? "CNY",
      );
      lines.push({
        id: lineId,
        documentId,
        lineNo: index + 1,
        greenBeanLotId: line.greenBeanLotId,
        locationId: line.locationId,
        quantityGrams: line.quantityGrams,
        qualityStatus: line.qualityStatus,
        unitCostPerGramMinor: line.unitCostPerGramMinor ?? null,
        currencyCode: line.currencyCode ?? "CNY",
      });
    }

    writeAudit(db, ownerId, "create_draft", "inventory_document", documentId, {
      documentType: "goods_receipt",
      lineCount: lines.length,
    });

    const document = mapDocument(
      db
        .prepare(`SELECT * FROM inventory_documents WHERE id = ?`)
        .get(documentId) as Record<string, unknown>,
    );
    return ok({ document, lines });
  });
}

export function postInventoryDocument(
  db: DatabaseSync,
  input: { documentId: string; idempotencyKey?: string },
  ownerId = LOCAL_OWNER_ID,
): Result<{
  document: InventoryDocument;
  movements: InventoryMovement[];
  balances: InventoryBalance[];
}> {
  return withTransaction(db, () => {
    const docRow = db
      .prepare(
        `SELECT * FROM inventory_documents WHERE id = ? AND owner_id = ?`,
      )
      .get(input.documentId, ownerId) as Record<string, unknown> | undefined;
    if (!docRow) return err("NOT_FOUND", "单据不存在");

    const document = mapDocument(docRow);
    if (document.status === "posted") {
      const movements = listMovementsForDocument(db, document.id);
      const balances = listBalancesTouchedByDocument(db, ownerId, document.id);
      return ok({ document, movements, balances }, ["幂等：单据已过账"]);
    }
    if (document.status !== "draft") {
      return err("CONFLICT", "仅草稿单据可过账", { status: document.status });
    }

    if (
      input.idempotencyKey &&
      input.idempotencyKey !== document.idempotencyKey
    ) {
      return err("CONFLICT", "过账幂等键与单据不一致");
    }

    const lineRows = db
      .prepare(
        `SELECT * FROM inventory_document_lines WHERE document_id = ? ORDER BY line_no`,
      )
      .all(document.id) as Record<string, unknown>[];
    const lines = lineRows.map(mapDocumentLine);
    if (!lines.length) return err("INVALID_INPUT", "单据无明细行");

    const movements: InventoryMovement[] = [];
    const touchedBalanceIds = new Set<string>();

    for (const line of lines) {
      const balance = getOrCreateBalanceForUpdate(
        db,
        ownerId,
        line.greenBeanLotId,
        line.locationId,
      );

      let mutationResult;
      if (document.documentType === "goods_receipt") {
        mutationResult = applyBalanceMutation(balance, {
          kind: "receipt",
          quantityGrams: line.quantityGrams,
          qualityStatus: line.qualityStatus,
        });
      } else {
        return err("INVALID_INPUT", "本接口当前仅支持入库单过账");
      }
      if (!mutationResult.ok) return mutationResult;

      const projection = mutationResult.value;
      persistBalance(db, balance, projection);
      touchedBalanceIds.add(balance.id);

      const movementId = crypto.randomUUID();
      const createdAt = nowIso();
      db.prepare(
        `INSERT INTO inventory_movements
         (id, owner_id, document_id, document_line_id, green_bean_lot_id, location_id,
          movement_type, quantity_grams, quality_status, direction, balance_after_on_hand, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'in', ?, ?)`,
      ).run(
        movementId,
        ownerId,
        document.id,
        line.id,
        line.greenBeanLotId,
        line.locationId,
        "goods_receipt",
        line.quantityGrams,
        line.qualityStatus,
        projection.onHandGrams,
        createdAt,
      );
      movements.push({
        id: movementId,
        ownerId,
        documentId: document.id,
        documentLineId: line.id,
        greenBeanLotId: line.greenBeanLotId,
        locationId: line.locationId,
        movementType: "goods_receipt",
        quantityGrams: line.quantityGrams,
        qualityStatus: line.qualityStatus,
        direction: "in",
        balanceAfterOnHand: projection.onHandGrams,
        createdAt,
      });
    }

    const postedAt = nowIso();
    db.prepare(
      `UPDATE inventory_documents
       SET status = 'posted', posted_at = ?, updated_at = ?
       WHERE id = ?`,
    ).run(postedAt, postedAt, document.id);

    writeAudit(db, ownerId, "post", "inventory_document", document.id, {
      movementCount: movements.length,
    });

    const posted = mapDocument(
      db
        .prepare(`SELECT * FROM inventory_documents WHERE id = ?`)
        .get(document.id) as Record<string, unknown>,
    );
    const balances = (
      db
        .prepare(
          `SELECT * FROM inventory_balances WHERE id IN (${[...touchedBalanceIds].map(() => "?").join(",")})`,
        )
        .all(...touchedBalanceIds) as Record<string, unknown>[]
    ).map(mapBalance);

    return ok({ document: posted, movements, balances });
  });
}

export function reverseInventoryDocument(
  db: DatabaseSync,
  input: { documentId: string; reason: string; idempotencyKey: string },
  ownerId = LOCAL_OWNER_ID,
): Result<{
  original: InventoryDocument;
  reversal: InventoryDocument;
  movements: InventoryMovement[];
}> {
  if (!input.idempotencyKey.trim()) {
    return err("INVALID_INPUT", "冲销幂等键不能为空");
  }
  if (!input.reason.trim()) {
    return err("INVALID_INPUT", "冲销原因不能为空");
  }

  return withTransaction(db, () => {
    const existingKey = db
      .prepare(
        `SELECT * FROM inventory_documents WHERE owner_id = ? AND idempotency_key = ?`,
      )
      .get(ownerId, input.idempotencyKey) as Record<string, unknown> | undefined;
    if (existingKey) {
      const reversal = mapDocument(existingKey);
      const originalId = reversal.referenceDocumentId;
      if (!originalId) return err("CONFLICT", "幂等键已被其他单据占用");
      const original = mapDocument(
        db
          .prepare(`SELECT * FROM inventory_documents WHERE id = ?`)
          .get(originalId) as Record<string, unknown>,
      );
      return ok(
        {
          original,
          reversal,
          movements: listMovementsForDocument(db, reversal.id),
        },
        ["幂等：返回已存在冲销单"],
      );
    }

    const originalRow = db
      .prepare(
        `SELECT * FROM inventory_documents WHERE id = ? AND owner_id = ?`,
      )
      .get(input.documentId, ownerId) as Record<string, unknown> | undefined;
    if (!originalRow) return err("NOT_FOUND", "原单据不存在");
    const original = mapDocument(originalRow);
    if (original.status !== "posted") {
      return err("CONFLICT", "仅已过账单据可冲销");
    }
    if (original.documentType !== "goods_receipt") {
      return err("INVALID_INPUT", "当前仅支持冲销入库单");
    }

    const lines = (
      db
        .prepare(
          `SELECT * FROM inventory_document_lines WHERE document_id = ? ORDER BY line_no`,
        )
        .all(original.id) as Record<string, unknown>[]
    ).map(mapDocumentLine);

    const reversalId = crypto.randomUUID();
    const now = nowIso();
    db.prepare(
      `INSERT INTO inventory_documents
       (id, owner_id, document_type, status, idempotency_key, reference_document_id, notes, posted_at, created_at, updated_at)
       VALUES (?, ?, 'reversal', 'posted', ?, ?, ?, ?, ?, ?)`,
    ).run(
      reversalId,
      ownerId,
      input.idempotencyKey,
      original.id,
      input.reason.trim(),
      now,
      now,
      now,
    );

    const movements: InventoryMovement[] = [];
    for (const [index, line] of lines.entries()) {
      const lineId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO inventory_document_lines
         (id, document_id, line_no, green_bean_lot_id, location_id, quantity_grams,
          quality_status, unit_cost_per_gram_minor, currency_code)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        lineId,
        reversalId,
        index + 1,
        line.greenBeanLotId,
        line.locationId,
        line.quantityGrams,
        line.qualityStatus,
        line.unitCostPerGramMinor,
        line.currencyCode,
      );

      const balance = getOrCreateBalanceForUpdate(
        db,
        ownerId,
        line.greenBeanLotId,
        line.locationId,
      );
      const mutated = applyBalanceMutation(balance, {
        kind: "reversal_out",
        quantityGrams: line.quantityGrams,
        qualityStatus: line.qualityStatus,
      });
      if (!mutated.ok) return mutated;
      persistBalance(db, balance, mutated.value);

      const movementId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO inventory_movements
         (id, owner_id, document_id, document_line_id, green_bean_lot_id, location_id,
          movement_type, quantity_grams, quality_status, direction, balance_after_on_hand, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'goods_receipt_reversal', ?, ?, 'out', ?, ?)`,
      ).run(
        movementId,
        ownerId,
        reversalId,
        lineId,
        line.greenBeanLotId,
        line.locationId,
        line.quantityGrams,
        line.qualityStatus,
        mutated.value.onHandGrams,
        now,
      );
      movements.push({
        id: movementId,
        ownerId,
        documentId: reversalId,
        documentLineId: lineId,
        greenBeanLotId: line.greenBeanLotId,
        locationId: line.locationId,
        movementType: "goods_receipt_reversal",
        quantityGrams: line.quantityGrams,
        qualityStatus: line.qualityStatus,
        direction: "out",
        balanceAfterOnHand: mutated.value.onHandGrams,
        createdAt: now,
      });
    }

    db.prepare(
      `UPDATE inventory_documents SET status = 'reversed', updated_at = ? WHERE id = ?`,
    ).run(now, original.id);

    writeAudit(db, ownerId, "reverse", "inventory_document", original.id, {
      reversalId,
      reason: input.reason,
    });

    const reversal = mapDocument(
      db
        .prepare(`SELECT * FROM inventory_documents WHERE id = ?`)
        .get(reversalId) as Record<string, unknown>,
    );
    const refreshedOriginal = mapDocument(
      db
        .prepare(`SELECT * FROM inventory_documents WHERE id = ?`)
        .get(original.id) as Record<string, unknown>,
    );

    return ok({ original: refreshedOriginal, reversal, movements });
  });
}

export function releasePendingQuantity(
  db: DatabaseSync,
  input: {
    greenBeanLotId: string;
    locationId: string;
    quantityGrams: number;
    idempotencyKey: string;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<{ document: InventoryDocument; balance: InventoryBalance }> {
  return withTransaction(db, () => {
    const existing = db
      .prepare(
        `SELECT * FROM inventory_documents WHERE owner_id = ? AND idempotency_key = ?`,
      )
      .get(ownerId, input.idempotencyKey) as Record<string, unknown> | undefined;
    if (existing) {
      const document = mapDocument(existing);
      const balance = getOrCreateBalanceForUpdate(
        db,
        ownerId,
        input.greenBeanLotId,
        input.locationId,
      );
      return ok({ document, balance }, ["幂等：质量放行已处理"]);
    }

    const balance = getOrCreateBalanceForUpdate(
      db,
      ownerId,
      input.greenBeanLotId,
      input.locationId,
    );
    const mutated = applyBalanceMutation(balance, {
      kind: "quality_release",
      quantityGrams: input.quantityGrams,
    });
    if (!mutated.ok) return mutated;

    const documentId = crypto.randomUUID();
    const now = nowIso();
    db.prepare(
      `INSERT INTO inventory_documents
       (id, owner_id, document_type, status, idempotency_key, reference_document_id, notes, posted_at, created_at, updated_at)
       VALUES (?, ?, 'quality_release', 'posted', ?, NULL, ?, ?, ?, ?)`,
    ).run(
      documentId,
      ownerId,
      input.idempotencyKey,
      `放行 ${input.quantityGrams} g`,
      now,
      now,
      now,
    );
    const lineId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO inventory_document_lines
       (id, document_id, line_no, green_bean_lot_id, location_id, quantity_grams, quality_status, unit_cost_per_gram_minor, currency_code)
       VALUES (?, ?, 1, ?, ?, ?, 'released', NULL, 'CNY')`,
    ).run(
      lineId,
      documentId,
      input.greenBeanLotId,
      input.locationId,
      input.quantityGrams,
    );

    persistBalance(db, balance, mutated.value);
    db.prepare(
      `INSERT INTO inventory_movements
       (id, owner_id, document_id, document_line_id, green_bean_lot_id, location_id,
        movement_type, quantity_grams, quality_status, direction, balance_after_on_hand, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'quality_release', ?, 'released', 'in', ?, ?)`,
    ).run(
      crypto.randomUUID(),
      ownerId,
      documentId,
      lineId,
      input.greenBeanLotId,
      input.locationId,
      input.quantityGrams,
      mutated.value.onHandGrams,
      now,
    );

    writeAudit(db, ownerId, "quality_release", "inventory_balance", balance.id, {
      quantityGrams: input.quantityGrams,
    });

    const document = mapDocument(
      db
        .prepare(`SELECT * FROM inventory_documents WHERE id = ?`)
        .get(documentId) as Record<string, unknown>,
    );
    const refreshed = mapBalance(
      db
        .prepare(`SELECT * FROM inventory_balances WHERE id = ?`)
        .get(balance.id) as Record<string, unknown>,
    );
    return ok({ document, balance: refreshed });
  });
}

export function reserveReleasedQuantity(
  db: DatabaseSync,
  input: {
    greenBeanLotId: string;
    locationId: string;
    quantityGrams: number;
    idempotencyKey: string;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<{ document: InventoryDocument; balance: InventoryBalance }> {
  return withTransaction(db, () => {
    const existing = db
      .prepare(
        `SELECT * FROM inventory_documents WHERE owner_id = ? AND idempotency_key = ?`,
      )
      .get(ownerId, input.idempotencyKey) as Record<string, unknown> | undefined;
    if (existing) {
      const document = mapDocument(existing);
      const balance = getOrCreateBalanceForUpdate(
        db,
        ownerId,
        input.greenBeanLotId,
        input.locationId,
      );
      return ok({ document, balance }, ["幂等：预留已处理"]);
    }

    const balance = getOrCreateBalanceForUpdate(
      db,
      ownerId,
      input.greenBeanLotId,
      input.locationId,
    );
    const mutated = applyBalanceMutation(balance, {
      kind: "reserve",
      quantityGrams: input.quantityGrams,
    });
    if (!mutated.ok) return mutated;

    const documentId = crypto.randomUUID();
    const now = nowIso();
    db.prepare(
      `INSERT INTO inventory_documents
       (id, owner_id, document_type, status, idempotency_key, reference_document_id, notes, posted_at, created_at, updated_at)
       VALUES (?, ?, 'reservation', 'posted', ?, NULL, ?, ?, ?, ?)`,
    ).run(
      documentId,
      ownerId,
      input.idempotencyKey,
      `预留 ${input.quantityGrams} g`,
      now,
      now,
      now,
    );
    persistBalance(db, balance, mutated.value);
    db.prepare(
      `INSERT INTO inventory_movements
       (id, owner_id, document_id, document_line_id, green_bean_lot_id, location_id,
        movement_type, quantity_grams, quality_status, direction, balance_after_on_hand, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, 'reservation', ?, 'released', 'out', ?, ?)`,
    ).run(
      crypto.randomUUID(),
      ownerId,
      documentId,
      input.greenBeanLotId,
      input.locationId,
      input.quantityGrams,
      mutated.value.onHandGrams,
      now,
    );

    const document = mapDocument(
      db
        .prepare(`SELECT * FROM inventory_documents WHERE id = ?`)
        .get(documentId) as Record<string, unknown>,
    );
    const refreshed = mapBalance(
      db
        .prepare(`SELECT * FROM inventory_balances WHERE id = ?`)
        .get(balance.id) as Record<string, unknown>,
    );
    return ok({ document, balance: refreshed });
  });
}

/** 释放生豆预留：reserved ↓，实物不变。 */
export function releaseReservedQuantity(
  db: DatabaseSync,
  input: {
    greenBeanLotId: string;
    locationId: string;
    quantityGrams: number;
    idempotencyKey: string;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<{ document: InventoryDocument; balance: InventoryBalance }> {
  if (!input.idempotencyKey.trim()) {
    return err("INVALID_INPUT", "幂等键不能为空");
  }
  return withTransaction(db, () => {
    const existing = db
      .prepare(
        `SELECT * FROM inventory_documents WHERE owner_id = ? AND idempotency_key = ?`,
      )
      .get(ownerId, input.idempotencyKey) as Record<string, unknown> | undefined;
    if (existing) {
      const document = mapDocument(existing);
      const balance = getOrCreateBalanceForUpdate(
        db,
        ownerId,
        input.greenBeanLotId,
        input.locationId,
      );
      return ok({ document, balance }, ["幂等：预留释放已处理"]);
    }

    const balance = getOrCreateBalanceForUpdate(
      db,
      ownerId,
      input.greenBeanLotId,
      input.locationId,
    );
    const mutated = applyBalanceMutation(balance, {
      kind: "release_reservation",
      quantityGrams: input.quantityGrams,
    });
    if (!mutated.ok) return mutated;

    const documentId = crypto.randomUUID();
    const now = nowIso();
    db.prepare(
      `INSERT INTO inventory_documents
       (id, owner_id, document_type, status, idempotency_key, reference_document_id, notes, posted_at, created_at, updated_at)
       VALUES (?, ?, 'reservation_release', 'posted', ?, NULL, ?, ?, ?, ?)`,
    ).run(
      documentId,
      ownerId,
      input.idempotencyKey,
      `释放预留 ${input.quantityGrams} g`,
      now,
      now,
      now,
    );
    persistBalance(db, balance, mutated.value);
    db.prepare(
      `INSERT INTO inventory_movements
       (id, owner_id, document_id, document_line_id, green_bean_lot_id, location_id,
        movement_type, quantity_grams, quality_status, direction, balance_after_on_hand, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, 'reservation_release', ?, 'released', 'in', ?, ?)`,
    ).run(
      crypto.randomUUID(),
      ownerId,
      documentId,
      input.greenBeanLotId,
      input.locationId,
      input.quantityGrams,
      mutated.value.onHandGrams,
      now,
    );

    writeAudit(db, ownerId, "reservation_release", "inventory_balance", balance.id, {
      quantityGrams: input.quantityGrams,
    });

    const document = mapDocument(
      db
        .prepare(`SELECT * FROM inventory_documents WHERE id = ?`)
        .get(documentId) as Record<string, unknown>,
    );
    const refreshed = mapBalance(
      db
        .prepare(`SELECT * FROM inventory_balances WHERE id = ?`)
        .get(balance.id) as Record<string, unknown>,
    );
    return ok({ document, balance: refreshed });
  });
}

function listMovementsForDocument(db: DatabaseSync, documentId: string) {
  return (
    db
      .prepare(
        `SELECT * FROM inventory_movements WHERE document_id = ? ORDER BY created_at`,
      )
      .all(documentId) as Record<string, unknown>[]
  ).map(mapMovement);
}

function listBalancesTouchedByDocument(
  db: DatabaseSync,
  ownerId: string,
  documentId: string,
) {
  return (
    db
      .prepare(
        `SELECT DISTINCT b.*
         FROM inventory_balances b
         JOIN inventory_movements m
           ON m.green_bean_lot_id = b.green_bean_lot_id
          AND m.location_id = b.location_id
          AND m.owner_id = b.owner_id
         WHERE m.document_id = ? AND b.owner_id = ?`,
      )
      .all(documentId, ownerId) as Record<string, unknown>[]
  ).map(mapBalance);
}

export function listMovements(
  db: DatabaseSync,
  ownerId = LOCAL_OWNER_ID,
  limit = 50,
): InventoryMovement[] {
  return (
    db
      .prepare(
        `SELECT * FROM inventory_movements WHERE owner_id = ? ORDER BY created_at DESC LIMIT ?`,
      )
      .all(ownerId, limit) as Record<string, unknown>[]
  ).map(mapMovement);
}

export function listDocuments(
  db: DatabaseSync,
  ownerId = LOCAL_OWNER_ID,
): InventoryDocument[] {
  return (
    db
      .prepare(
        `SELECT * FROM inventory_documents WHERE owner_id = ? ORDER BY created_at DESC`,
      )
      .all(ownerId) as Record<string, unknown>[]
  ).map(mapDocument);
}

export function rebuildBalanceFromMovements(
  db: DatabaseSync,
  ownerId: string,
  lotId: string,
  locationId: string,
): Result<ReturnType<typeof emptyBalanceProjection>> {
  const movements = (
    db
      .prepare(
        `SELECT * FROM inventory_movements
         WHERE owner_id = ? AND green_bean_lot_id = ? AND location_id = ?
         ORDER BY created_at ASC, id ASC`,
      )
      .all(ownerId, lotId, locationId) as Record<string, unknown>[]
  ).map(mapMovement);

  let projection = emptyBalanceProjection();
  for (const m of movements) {
    if (m.movementType === "goods_receipt") {
      const r = applyBalanceMutation(projection, {
        kind: "receipt",
        quantityGrams: m.quantityGrams,
        qualityStatus: m.qualityStatus,
      });
      if (!r.ok) return r;
      projection = r.value;
    } else if (m.movementType === "goods_receipt_reversal") {
      const r = applyBalanceMutation(projection, {
        kind: "reversal_out",
        quantityGrams: m.quantityGrams,
        qualityStatus: m.qualityStatus,
      });
      if (!r.ok) return r;
      projection = r.value;
    } else if (m.movementType === "quality_release") {
      const r = applyBalanceMutation(projection, {
        kind: "quality_release",
        quantityGrams: m.quantityGrams,
      });
      if (!r.ok) return r;
      projection = r.value;
    } else if (m.movementType === "reservation") {
      const r = applyBalanceMutation(projection, {
        kind: "reserve",
        quantityGrams: m.quantityGrams,
      });
      if (!r.ok) return r;
      projection = r.value;
    } else if (m.movementType === "roast_issue") {
      const r = applyBalanceMutation(projection, {
        kind: "issue_out",
        quantityGrams: m.quantityGrams,
      });
      if (!r.ok) return r;
      projection = r.value;
    } else if (m.movementType === "roast_return") {
      const r = applyBalanceMutation(projection, {
        kind: "return_in",
        quantityGrams: m.quantityGrams,
      });
      if (!r.ok) return r;
      projection = r.value;
    } else if (m.movementType === "reservation_release") {
      const r = applyBalanceMutation(projection, {
        kind: "release_reservation",
        quantityGrams: m.quantityGrams,
      });
      if (!r.ok) return r;
      projection = r.value;
    } else {
      return err(
        "INVALID_INPUT",
        `无法重建余额：未知流水类型 ${m.movementType}`,
        { movementId: m.id, movementType: m.movementType },
      );
    }
  }
  return ok(projection);
}

type IssueStockInput = {
  greenBeanLotId: string;
  locationId: string;
  quantityGrams: number;
  idempotencyKey: string;
  notes?: string | null;
};

type ReturnStockInput = {
  greenBeanLotId: string;
  locationId: string;
  quantityGrams: number;
  idempotencyKey: string;
  referenceDocumentId: string;
  notes?: string | null;
};

/** 调用方须已持有事务（如烘焙确认领料） */
export function issueReleasedStockInTx(
  db: DatabaseSync,
  input: IssueStockInput,
  ownerId = LOCAL_OWNER_ID,
): Result<{ document: InventoryDocument; balance: InventoryBalance }> {
  const existing = db
    .prepare(
      `SELECT * FROM inventory_documents WHERE owner_id = ? AND idempotency_key = ?`,
    )
    .get(ownerId, input.idempotencyKey) as Record<string, unknown> | undefined;
  if (existing) {
    const document = mapDocument(existing);
    const balance = getOrCreateBalanceForUpdate(
      db,
      ownerId,
      input.greenBeanLotId,
      input.locationId,
    );
    return ok({ document, balance }, ["幂等：领料已处理"]);
  }

  const balance = getOrCreateBalanceForUpdate(
    db,
    ownerId,
    input.greenBeanLotId,
    input.locationId,
  );
  const mutated = applyBalanceMutation(balance, {
    kind: "issue_out",
    quantityGrams: input.quantityGrams,
  });
  if (!mutated.ok) return mutated;

  const documentId = crypto.randomUUID();
  const now = nowIso();
  db.prepare(
    `INSERT INTO inventory_documents
     (id, owner_id, document_type, status, idempotency_key, reference_document_id, notes, posted_at, created_at, updated_at)
     VALUES (?, ?, 'roast_issue', 'posted', ?, NULL, ?, ?, ?, ?)`,
  ).run(
    documentId,
    ownerId,
    input.idempotencyKey,
    input.notes ?? `烘焙领料 ${input.quantityGrams} g`,
    now,
    now,
    now,
  );
  const lineId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO inventory_document_lines
     (id, document_id, line_no, green_bean_lot_id, location_id, quantity_grams, quality_status, unit_cost_per_gram_minor, currency_code)
     VALUES (?, ?, 1, ?, ?, ?, 'released', NULL, 'CNY')`,
  ).run(
    lineId,
    documentId,
    input.greenBeanLotId,
    input.locationId,
    input.quantityGrams,
  );

  persistBalance(db, balance, mutated.value);
  db.prepare(
    `INSERT INTO inventory_movements
     (id, owner_id, document_id, document_line_id, green_bean_lot_id, location_id,
      movement_type, quantity_grams, quality_status, direction, balance_after_on_hand, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'roast_issue', ?, 'released', 'out', ?, ?)`,
  ).run(
    crypto.randomUUID(),
    ownerId,
    documentId,
    lineId,
    input.greenBeanLotId,
    input.locationId,
    input.quantityGrams,
    mutated.value.onHandGrams,
    now,
  );

  writeAudit(db, ownerId, "roast_issue", "inventory_balance", balance.id, {
    quantityGrams: input.quantityGrams,
  });

  const document = mapDocument(
    db
      .prepare(`SELECT * FROM inventory_documents WHERE id = ?`)
      .get(documentId) as Record<string, unknown>,
  );
  const refreshed = mapBalance(
    db
      .prepare(`SELECT * FROM inventory_balances WHERE id = ?`)
      .get(balance.id) as Record<string, unknown>,
  );
  return ok({ document, balance: refreshed });
}

/** 生产领料：从可用已放行扣减实物，写 roast_issue 单据与流水 */
export function issueReleasedStock(
  db: DatabaseSync,
  input: IssueStockInput,
  ownerId = LOCAL_OWNER_ID,
): Result<{ document: InventoryDocument; balance: InventoryBalance }> {
  return withTransaction(db, () => issueReleasedStockInTx(db, input, ownerId));
}

/** 调用方须已持有事务 */
export function returnReleasedStockInTx(
  db: DatabaseSync,
  input: ReturnStockInput,
  ownerId = LOCAL_OWNER_ID,
): Result<{ document: InventoryDocument; balance: InventoryBalance }> {
  const existing = db
    .prepare(
      `SELECT * FROM inventory_documents WHERE owner_id = ? AND idempotency_key = ?`,
    )
    .get(ownerId, input.idempotencyKey) as Record<string, unknown> | undefined;
  if (existing) {
    const document = mapDocument(existing);
    const balance = getOrCreateBalanceForUpdate(
      db,
      ownerId,
      input.greenBeanLotId,
      input.locationId,
    );
    return ok({ document, balance }, ["幂等：退料已处理"]);
  }

  const ref = db
    .prepare(`SELECT * FROM inventory_documents WHERE id = ? AND owner_id = ?`)
    .get(input.referenceDocumentId, ownerId) as
    | Record<string, unknown>
    | undefined;
  if (!ref) {
    return err("NOT_FOUND", "找不到原领料单据");
  }
  const refDoc = mapDocument(ref);
  if (refDoc.documentType !== "roast_issue" || refDoc.status !== "posted") {
    return err("INVALID_INPUT", "退料必须关联已过账的烘焙领料单");
  }

  const issueLines = (
    db
      .prepare(
        `SELECT * FROM inventory_document_lines WHERE document_id = ? ORDER BY line_no`,
      )
      .all(refDoc.id) as Record<string, unknown>[]
  ).map(mapDocumentLine);
  const matchingLine = issueLines.find(
    (l) =>
      l.greenBeanLotId === input.greenBeanLotId &&
      l.locationId === input.locationId,
  );
  if (!matchingLine) {
    return err("INVALID_INPUT", "退料 Lot/仓位必须与原领料单据一致");
  }

  const alreadyReturned = Number(
    (
      db
        .prepare(
          `SELECT COALESCE(SUM(m.quantity_grams), 0) AS q
           FROM inventory_movements m
           JOIN inventory_documents d ON d.id = m.document_id
           WHERE d.reference_document_id = ?
             AND d.document_type = 'roast_return'
             AND m.movement_type = 'roast_return'
             AND m.green_bean_lot_id = ?
             AND m.location_id = ?`,
        )
        .get(
          refDoc.id,
          input.greenBeanLotId,
          input.locationId,
        ) as { q: number }
    ).q,
  );
  const againstIssue = validateReturnAgainstIssueDocument({
    issueQuantityGrams: matchingLine.quantityGrams,
    alreadyReturnedGrams: alreadyReturned,
    returnGrams: input.quantityGrams,
    issueLotId: matchingLine.greenBeanLotId,
    issueLocationId: matchingLine.locationId,
    returnLotId: input.greenBeanLotId,
    returnLocationId: input.locationId,
  });
  if (!againstIssue.ok) return againstIssue;

  const balance = getOrCreateBalanceForUpdate(
    db,
    ownerId,
    input.greenBeanLotId,
    input.locationId,
  );
  const mutated = applyBalanceMutation(balance, {
    kind: "return_in",
    quantityGrams: input.quantityGrams,
  });
  if (!mutated.ok) return mutated;

  const documentId = crypto.randomUUID();
  const now = nowIso();
  db.prepare(
    `INSERT INTO inventory_documents
     (id, owner_id, document_type, status, idempotency_key, reference_document_id, notes, posted_at, created_at, updated_at)
     VALUES (?, ?, 'roast_return', 'posted', ?, ?, ?, ?, ?, ?)`,
  ).run(
    documentId,
    ownerId,
    input.idempotencyKey,
    input.referenceDocumentId,
    input.notes ?? `烘焙退料 ${input.quantityGrams} g`,
    now,
    now,
    now,
  );
  const lineId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO inventory_document_lines
     (id, document_id, line_no, green_bean_lot_id, location_id, quantity_grams, quality_status, unit_cost_per_gram_minor, currency_code)
     VALUES (?, ?, 1, ?, ?, ?, 'released', NULL, 'CNY')`,
  ).run(
    lineId,
    documentId,
    input.greenBeanLotId,
    input.locationId,
    input.quantityGrams,
  );

  persistBalance(db, balance, mutated.value);
  db.prepare(
    `INSERT INTO inventory_movements
     (id, owner_id, document_id, document_line_id, green_bean_lot_id, location_id,
      movement_type, quantity_grams, quality_status, direction, balance_after_on_hand, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'roast_return', ?, 'released', 'in', ?, ?)`,
  ).run(
    crypto.randomUUID(),
    ownerId,
    documentId,
    lineId,
    input.greenBeanLotId,
    input.locationId,
    input.quantityGrams,
    mutated.value.onHandGrams,
    now,
  );

  writeAudit(db, ownerId, "roast_return", "inventory_balance", balance.id, {
    quantityGrams: input.quantityGrams,
    referenceDocumentId: input.referenceDocumentId,
  });

  const document = mapDocument(
    db
      .prepare(`SELECT * FROM inventory_documents WHERE id = ?`)
      .get(documentId) as Record<string, unknown>,
  );
  const refreshed = mapBalance(
    db
      .prepare(`SELECT * FROM inventory_balances WHERE id = ?`)
      .get(balance.id) as Record<string, unknown>,
  );
  return ok({ document, balance: refreshed });
}

/** 生产退料：退回已放行实物，须关联原领料单据 */
export function returnReleasedStock(
  db: DatabaseSync,
  input: ReturnStockInput,
  ownerId = LOCAL_OWNER_ID,
): Result<{ document: InventoryDocument; balance: InventoryBalance }> {
  return withTransaction(db, () => returnReleasedStockInTx(db, input, ownerId));
}

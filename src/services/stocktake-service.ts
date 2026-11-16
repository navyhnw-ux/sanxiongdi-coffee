import type { DatabaseSync } from "node:sqlite";
import {
  assertStocktakePostable,
  calculateStocktakeVariance,
  type StocktakeStatus,
} from "@/domain/order";
import { err, ok, type Result } from "@/domain/result";
import { withTransaction, type DbHandle } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";

export type Stocktake = {
  id: string;
  code: string;
  status: StocktakeStatus;
  notes: string | null;
  isDemo: boolean;
  postedAt: string | null;
  createdAt: string;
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

function mapStocktake(row: Record<string, unknown>): Stocktake {
  return {
    id: String(row.id),
    code: String(row.code),
    status: row.status as StocktakeStatus,
    notes: (row.notes as string | null) ?? null,
    isDemo: Boolean(row.is_demo),
    postedAt: (row.posted_at as string | null) ?? null,
    createdAt: String(row.created_at),
  };
}

export function listStocktakes(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): Stocktake[] {
  return (
    db
      .prepare(
        `SELECT * FROM stocktakes WHERE owner_id = ? ORDER BY created_at DESC`,
      )
      .all(ownerId) as Record<string, unknown>[]
  ).map(mapStocktake);
}

export function getStocktakeDetail(
  db: DbHandle,
  stocktakeId: string,
  ownerId = LOCAL_OWNER_ID,
) {
  const row = db
    .prepare(`SELECT * FROM stocktakes WHERE id = ? AND owner_id = ?`)
    .get(stocktakeId, ownerId) as Record<string, unknown> | undefined;
  if (!row) return null;
  const lines = db
    .prepare(
      `SELECT * FROM stocktake_lines WHERE stocktake_id = ? ORDER BY line_no`,
    )
    .all(stocktakeId) as Record<string, unknown>[];
  return {
    stocktake: mapStocktake(row),
    lines: lines.map((l) => ({
      id: String(l.id),
      lineNo: Number(l.line_no),
      itemKind: String(l.item_kind),
      finishedLotId: (l.finished_lot_id as string | null) ?? null,
      systemQty: Number(l.system_qty),
      countedQty: Number(l.counted_qty),
      variance: Number(l.variance),
      reason: (l.reason as string | null) ?? null,
    })),
  };
}

export function createFinishedGoodsStocktakeDraft(
  db: DbHandle,
  input: {
    lines: Array<{
      finishedLotId: string;
      countedQty: number;
      reason?: string | null;
    }>;
    notes?: string | null;
    isDemo?: boolean;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<Stocktake> {
  if (input.lines.length === 0) {
    return err("INVALID_INPUT", "盘点至少一行");
  }

  const prepared: Array<{
    finishedLotId: string;
    systemQty: number;
    countedQty: number;
    variance: number;
    reason: string | null;
  }> = [];

  for (const line of input.lines) {
    const lot = db
      .prepare(`SELECT * FROM finished_lots WHERE id = ? AND owner_id = ?`)
      .get(line.finishedLotId, ownerId) as Record<string, unknown> | undefined;
    if (!lot) return err("NOT_FOUND", `找不到成品 Lot ${line.finishedLotId}`);
    const variance = calculateStocktakeVariance({
      systemQty: Number(lot.on_hand_bags),
      countedQty: line.countedQty,
    });
    if (!variance.ok) return variance;
    prepared.push({
      finishedLotId: line.finishedLotId,
      systemQty: Number(lot.on_hand_bags),
      countedQty: line.countedQty,
      variance: variance.value.variance,
      reason: line.reason ?? null,
    });
  }

  return withTransaction(db, () => {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const code = `ST-${Date.now().toString(36).toUpperCase()}`;
    db.prepare(
      `INSERT INTO stocktakes
       (id, owner_id, code, status, notes, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, 'draft', ?, ?, ?, ?)`,
    ).run(
      id,
      ownerId,
      code,
      input.notes ?? null,
      input.isDemo ? 1 : 0,
      now,
      now,
    );
    prepared.forEach((line, idx) => {
      db.prepare(
        `INSERT INTO stocktake_lines
         (id, stocktake_id, line_no, item_kind, finished_lot_id, system_qty, counted_qty, variance, reason)
         VALUES (?, ?, ?, 'finished_lot', ?, ?, ?, ?, ?)`,
      ).run(
        crypto.randomUUID(),
        id,
        idx + 1,
        line.finishedLotId,
        line.systemQty,
        line.countedQty,
        line.variance,
        line.reason,
      );
    });
    writeAudit(db, "stocktake.create", "stocktake", id, { code });
    return ok(mapStocktake(
      db.prepare(`SELECT * FROM stocktakes WHERE id = ?`).get(id) as Record<
        string,
        unknown
      >,
    ));
  });
}

/**
 * 盘点过账：按差异写成品流水并调整 on_hand；不直接 UPDATE 跳过流水。
 * 有预留时不允许盘亏到低于预留。
 */
export function postStocktake(
  db: DbHandle,
  stocktakeId: string,
  ownerId = LOCAL_OWNER_ID,
): Result<Stocktake> {
  const detail = getStocktakeDetail(db, stocktakeId, ownerId);
  if (!detail) return err("NOT_FOUND", "找不到盘点单");
  const gate = assertStocktakePostable({
    status: detail.stocktake.status,
    lines: detail.lines.map((l) => ({
      variance: l.variance,
      reason: l.reason,
    })),
  });
  if (!gate.ok) return gate;

  return withTransaction(db, () => {
    const now = new Date().toISOString();
    for (const line of detail.lines) {
      if (line.variance === 0 || !line.finishedLotId) continue;
      const lot = db
        .prepare(`SELECT * FROM finished_lots WHERE id = ?`)
        .get(line.finishedLotId) as Record<string, unknown>;
      const pending = Number(lot.pending_bags ?? 0);
      const released = Number(lot.released_bags ?? 0);
      const rejected = Number(lot.rejected_bags ?? 0);
      const quarantined = Number(lot.quarantined_bags ?? 0);
      const reserved = Number(lot.reserved_bags ?? 0);
      let nextPending = pending;
      let nextReleased = released;
      const abs = Math.abs(line.variance);
      if (line.variance > 0) {
        nextPending = pending + abs;
      } else {
        // 盘亏优先扣 released 未预留部分，再扣 pending
        let remain = abs;
        const releasable = Math.max(0, released - reserved);
        const fromReleased = Math.min(releasable, remain);
        nextReleased = released - fromReleased;
        remain -= fromReleased;
        if (remain > pending) {
          return err(
            "INSUFFICIENT_STOCK",
            `盘亏超过可扣减分层（Lot ${lot.lot_code}）`,
          );
        }
        nextPending = pending - remain;
      }
      const nextOnHand =
        nextPending + nextReleased + rejected + quarantined;
      if (nextOnHand < reserved) {
        return err(
          "INSUFFICIENT_STOCK",
          `盘亏后在库将低于预留（Lot ${lot.lot_code}）`,
        );
      }
      if (nextOnHand < 0) {
        return err("NEGATIVE_QUANTITY", "盘亏后在库不能为负");
      }
      const status =
        nextPending > 0
          ? "pending"
          : nextReleased > 0
            ? "released"
            : rejected > 0
              ? "rejected"
              : quarantined > 0
                ? "quarantined"
                : "pending";
      db.prepare(
        `UPDATE finished_lots
         SET on_hand_bags = ?, pending_bags = ?, released_bags = ?, quality_status = ?, updated_at = ?
         WHERE id = ?`,
      ).run(nextOnHand, nextPending, nextReleased, status, now, line.finishedLotId);
      db.prepare(
        `INSERT INTO finished_lot_movements
         (id, owner_id, finished_lot_id, movement_type, direction, quantity_bags, quality_status,
          balance_after_on_hand, balance_after_reserved, reference_type, reference_id, notes, created_at)
         VALUES (?, ?, ?, 'stocktake_adjust', ?, ?, ?, ?, ?, 'stocktake', ?, ?, ?)`,
      ).run(
        crypto.randomUUID(),
        ownerId,
        line.finishedLotId,
        line.variance > 0 ? "in" : "out",
        Math.abs(line.variance),
        String(lot.quality_status),
        nextOnHand,
        Number(lot.reserved_bags ?? 0),
        stocktakeId,
        line.reason,
        now,
      );
    }

    db.prepare(
      `UPDATE stocktakes SET status = 'posted', posted_at = ?, updated_at = ? WHERE id = ?`,
    ).run(now, now, stocktakeId);
    writeAudit(db, "stocktake.post", "stocktake", stocktakeId, {});
    return ok(
      mapStocktake(
        db
          .prepare(`SELECT * FROM stocktakes WHERE id = ?`)
          .get(stocktakeId) as Record<string, unknown>,
      ),
    );
  });
}

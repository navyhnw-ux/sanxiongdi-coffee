import type { DatabaseSync } from "node:sqlite";
import type { AnalysisInputSnapshot } from "@/domain/analysis-snapshot";
import {
  isAnalysisSnapshotStale,
  type SnapshotInvalidationTrigger,
} from "@/domain/analysis-snapshot";
import { SAMPLE_ELIGIBILITY_RULE_VERSION } from "@/domain/sample-eligibility";
import { SUGGESTION_RULE_VERSION } from "@/domain/suggestion";
import type { DbHandle } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";

export type StoredAnalysisSnapshot = {
  id: string;
  ownerId: string;
  roastBatchId: string;
  suggestionRunId: string | null;
  purpose: string;
  snapshot: AnalysisInputSnapshot;
  stale: boolean;
  staleTriggers: SnapshotInvalidationTrigger[];
  createdAt: string;
  invalidatedAt: string | null;
};

export function persistAnalysisSnapshot(
  db: DbHandle,
  input: {
    roastBatchId: string;
    suggestionRunId?: string | null;
    snapshot: AnalysisInputSnapshot;
  },
  ownerId = LOCAL_OWNER_ID,
): StoredAnalysisSnapshot {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO analysis_input_snapshots
     (id, owner_id, roast_batch_id, suggestion_run_id, purpose, snapshot_json,
      stale, stale_triggers_json, created_at, invalidated_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?, NULL)`,
  ).run(
    id,
    ownerId,
    input.roastBatchId,
    input.suggestionRunId ?? null,
    input.snapshot.purpose,
    JSON.stringify(input.snapshot),
    now,
  );
  return {
    id,
    ownerId,
    roastBatchId: input.roastBatchId,
    suggestionRunId: input.suggestionRunId ?? null,
    purpose: input.snapshot.purpose,
    snapshot: input.snapshot,
    stale: false,
    staleTriggers: [],
    createdAt: now,
    invalidatedAt: null,
  };
}

export function listSnapshotsForBatch(
  db: DbHandle,
  roastBatchId: string,
  ownerId = LOCAL_OWNER_ID,
): StoredAnalysisSnapshot[] {
  const rows = db
    .prepare(
      `SELECT * FROM analysis_input_snapshots
       WHERE roast_batch_id = ? AND owner_id = ?
       ORDER BY created_at DESC`,
    )
    .all(roastBatchId, ownerId) as Record<string, unknown>[];
  return rows.map(mapRow);
}

function mapRow(row: Record<string, unknown>): StoredAnalysisSnapshot {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    roastBatchId: String(row.roast_batch_id),
    suggestionRunId: (row.suggestion_run_id as string | null) ?? null,
    purpose: String(row.purpose),
    snapshot: JSON.parse(String(row.snapshot_json)) as AnalysisInputSnapshot,
    stale: Boolean(row.stale),
    staleTriggers: row.stale_triggers_json
      ? (JSON.parse(String(row.stale_triggers_json)) as SnapshotInvalidationTrigger[])
      : [],
    createdAt: String(row.created_at),
    invalidatedAt: (row.invalidated_at as string | null) ?? null,
  };
}

/**
 * 标记该批次未失效快照为 stale（事件/杯测/曲线修订后）。
 * 不删除历史快照，保证可追溯。
 */
export function invalidateSnapshotsForBatch(
  db: DbHandle,
  roastBatchId: string,
  triggers: SnapshotInvalidationTrigger[],
  ownerId = LOCAL_OWNER_ID,
): number {
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `UPDATE analysis_input_snapshots
       SET stale = 1, stale_triggers_json = ?, invalidated_at = ?
       WHERE roast_batch_id = ? AND owner_id = ? AND stale = 0`,
    )
    .run(JSON.stringify(triggers), now, roastBatchId, ownerId);
  return Number(result.changes ?? 0);
}

/** 按当前曲线身份与规则版本复检；返回仍有效与已标 stale 的数量 */
export function revalidateBatchSnapshots(
  db: DatabaseSync,
  roastBatchId: string,
  current: {
    curveRunId: string | null;
    sourceFileSha256: string | null;
  },
  ownerId = LOCAL_OWNER_ID,
): { fresh: number; newlyStale: number } {
  const rows = listSnapshotsForBatch(db, roastBatchId, ownerId).filter(
    (r) => !r.stale,
  );
  let newlyStale = 0;
  for (const row of rows) {
    const check = isAnalysisSnapshotStale(row.snapshot, {
      sampleEligibilityRuleVersion: SAMPLE_ELIGIBILITY_RULE_VERSION,
      suggestionRuleVersion: SUGGESTION_RULE_VERSION,
      curveRunId: current.curveRunId,
      sourceFileSha256: current.sourceFileSha256,
    });
    if (check.stale) {
      db.prepare(
        `UPDATE analysis_input_snapshots
         SET stale = 1, stale_triggers_json = ?, invalidated_at = ?
         WHERE id = ?`,
      ).run(
        JSON.stringify(check.triggers),
        new Date().toISOString(),
        row.id,
      );
      newlyStale += 1;
    }
  }
  return { fresh: rows.length - newlyStale, newlyStale };
}

export function setBatchAnalysisEntityKey(
  db: DbHandle,
  batchId: string,
  entityKey: string,
): void {
  db.prepare(
    `UPDATE roast_batches SET analysis_entity_key = ?, updated_at = ? WHERE id = ?`,
  ).run(entityKey, new Date().toISOString(), batchId);
}

export function getBatchAnalysisEntityKey(
  db: DbHandle,
  batchId: string,
): string | null {
  const row = db
    .prepare(`SELECT analysis_entity_key FROM roast_batches WHERE id = ?`)
    .get(batchId) as { analysis_entity_key: string | null } | undefined;
  return row?.analysis_entity_key ?? null;
}

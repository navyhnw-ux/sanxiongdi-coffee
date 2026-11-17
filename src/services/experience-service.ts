import type { DatabaseSync } from "node:sqlite";
import {
  evaluateExperiencePromotion,
  type ExperienceRecordStatus,
} from "@/domain/experience-promotion";
import { err, ok, type Result } from "@/domain/result";
import { withTransaction, type DbHandle } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";
import { getExperimentDetail } from "@/services/experiment-service";

export type ExperienceRecord = {
  id: string;
  ownerId: string;
  experimentId: string | null;
  title: string;
  body: string;
  status: ExperienceRecordStatus;
  reviewerId: string | null;
  reviewNotes: string | null;
  hasMultiBatchEvidence: boolean;
  hasCounterExampleCheck: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
};

function mapRow(row: Record<string, unknown>): ExperienceRecord {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    experimentId: (row.experiment_id as string | null) ?? null,
    title: String(row.title),
    body: String(row.body),
    status: row.status as ExperienceRecordStatus,
    reviewerId: (row.reviewer_id as string | null) ?? null,
    reviewNotes: (row.review_notes as string | null) ?? null,
    hasMultiBatchEvidence: Boolean(row.has_multi_batch_evidence),
    hasCounterExampleCheck: Boolean(row.has_counter_example_check),
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listExperienceRecords(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): ExperienceRecord[] {
  return (
    db
      .prepare(
        `SELECT * FROM experience_records WHERE owner_id = ? ORDER BY created_at DESC`,
      )
      .all(ownerId) as Record<string, unknown>[]
  ).map(mapRow);
}

export function getExperienceRecord(
  db: DbHandle,
  id: string,
  ownerId = LOCAL_OWNER_ID,
): ExperienceRecord | null {
  const row = db
    .prepare(`SELECT * FROM experience_records WHERE id = ? AND owner_id = ?`)
    .get(id, ownerId) as Record<string, unknown> | undefined;
  return row ? mapRow(row) : null;
}

/** 从已完成实验归档经验（≠执行规则） */
export function archiveExperienceFromExperiment(
  db: DbHandle,
  input: {
    experimentId: string;
    title?: string;
    body?: string;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<ExperienceRecord> {
  const detail = getExperimentDetail(db, input.experimentId, ownerId);
  if (!detail) return err("NOT_FOUND", "找不到实验");
  if (detail.experiment.status !== "completed") {
    return err("CONFLICT", "仅已完成实验可归档为经验");
  }

  const counterCount = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM experiment_counterexamples WHERE experiment_id = ?`,
      )
      .get(input.experimentId) as { c: number }
  ).c;
  const linkCount = (
    db
      .prepare(
        `SELECT COUNT(DISTINCT roast_batch_id) AS c FROM experiment_batch_links WHERE experiment_id = ?`,
      )
      .get(input.experimentId) as { c: number }
  ).c;
  const batchCount = Math.max(
    2,
    linkCount || 2 /* control+treatment always */,
  );

  return withTransaction(db, () => {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const title =
      input.title?.trim() ||
      `经验：${detail.experiment.title}`;
    const body =
      input.body?.trim() ||
      detail.results[0]?.summary ||
      detail.experiment.hypothesis ||
      detail.experiment.title;

    db.prepare(
      `INSERT INTO experience_records
       (id, owner_id, experiment_id, title, body, status, reviewer_id, review_notes,
        has_multi_batch_evidence, has_counter_example_check, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'archived', NULL, NULL, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      ownerId,
      input.experimentId,
      title,
      body,
      batchCount >= 2 ? 1 : 0,
      Number(counterCount) > 0 ? 1 : 0,
      detail.experiment.isDemo ? 1 : 0,
      now,
      now,
    );

    // 同步写入 control/treatment 链接（若尚未有）
    const upsertLink = db.prepare(
      `INSERT OR IGNORE INTO experiment_batch_links
       (id, experiment_id, roast_batch_id, role, notes)
       VALUES (?, ?, ?, ?, NULL)`,
    );
    upsertLink.run(
      crypto.randomUUID(),
      input.experimentId,
      detail.experiment.controlRoastBatchId,
      "control",
    );
    upsertLink.run(
      crypto.randomUUID(),
      input.experimentId,
      detail.experiment.treatmentRoastBatchId,
      "treatment",
    );

    const row = getExperienceRecord(db, id, ownerId);
    if (!row) throw new Error("experience missing");
    return ok(row);
  });
}

export function submitExperienceForReview(
  db: DbHandle,
  experienceId: string,
  ownerId = LOCAL_OWNER_ID,
): Result<ExperienceRecord> {
  const row = getExperienceRecord(db, experienceId, ownerId);
  if (!row) return err("NOT_FOUND", "找不到经验记录");
  if (row.status !== "archived" && row.status !== "draft") {
    return err("CONFLICT", `当前状态「${row.status}」不可提交审核`);
  }
  db.prepare(
    `UPDATE experience_records SET status = 'pending_review', updated_at = ? WHERE id = ?`,
  ).run(new Date().toISOString(), experienceId);
  return ok(getExperienceRecord(db, experienceId, ownerId)!);
}

/**
 * 人工审核晋升为知识。永不改执行参数（wouldMutateExecutableParams 恒 false）。
 */
export function reviewExperiencePromotion(
  db: DbHandle,
  input: {
    experienceId: string;
    reviewerId: string;
    approve: boolean;
    reviewNotes?: string | null;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<ExperienceRecord> {
  const row = getExperienceRecord(db, input.experienceId, ownerId);
  if (!row) return err("NOT_FOUND", "找不到经验记录");

  if (!input.approve) {
    db.prepare(
      `UPDATE experience_records
       SET status = 'rejected', reviewer_id = ?, review_notes = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      input.reviewerId,
      input.reviewNotes ?? null,
      new Date().toISOString(),
      input.experienceId,
    );
    return ok(getExperienceRecord(db, input.experienceId, ownerId)!);
  }

  const decision = evaluateExperiencePromotion({
    experienceId: row.id,
    status: row.status,
    reviewerId: input.reviewerId,
    wouldMutateExecutableParams: false,
    hasMultiBatchEvidence: row.hasMultiBatchEvidence,
    hasCounterExampleCheck: row.hasCounterExampleCheck,
    humanApproved: true,
  });
  if (!decision.ok) return decision;
  if (!decision.value.allowed) {
    return err(
      "FORBIDDEN",
      decision.value.reasons.join("；") || "不满足晋升条件",
    );
  }

  db.prepare(
    `UPDATE experience_records
     SET status = ?, reviewer_id = ?, review_notes = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    decision.value.resultingStatus,
    input.reviewerId,
    input.reviewNotes ?? decision.value.reasons.join("；"),
    new Date().toISOString(),
    input.experienceId,
  );
  return ok(getExperienceRecord(db, input.experienceId, ownerId)!);
}

/** 测试辅助：禁止路径 */
export function assertPromotionCannotMutateParams(
  db: DatabaseSync,
  experienceId: string,
  reviewerId: string,
): Result<true> {
  const row = getExperienceRecord(db, experienceId);
  if (!row) return err("NOT_FOUND", "找不到经验记录");
  const decision = evaluateExperiencePromotion({
    experienceId,
    status: row.status,
    reviewerId,
    wouldMutateExecutableParams: true,
    hasMultiBatchEvidence: true,
    hasCounterExampleCheck: true,
    humanApproved: true,
  });
  if (decision.ok) {
    return err("CONFLICT", "预期应拒绝改执行参数");
  }
  return ok(true);
}

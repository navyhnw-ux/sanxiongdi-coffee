import type { DatabaseSync } from "node:sqlite";
import {
  evaluateExperimentVerificationEvidence,
  type ExperimentEvidenceSnapshot,
} from "@/domain/experience-evidence";
import {
  EXPERIENCE_PROMOTION_RULE_VERSION,
  evaluateExperiencePromotion,
  type ExperienceKnowledgeKind,
  type ExperienceRecordStatus,
} from "@/domain/experience-promotion";
import { err, ok, type Result } from "@/domain/result";
import { withTransaction, type DbHandle } from "@/db/client";
import type { StudioRole } from "@/lib/studio-roles";
import { LOCAL_OWNER_ID } from "@/lib/owner";
import { getExperimentDetail } from "@/services/experiment-service";

export type ExperienceRecord = {
  id: string;
  ownerId: string;
  experimentId: string | null;
  title: string;
  body: string;
  status: ExperienceRecordStatus;
  knowledgeKind: ExperienceKnowledgeKind;
  reviewerId: string | null;
  reviewNotes: string | null;
  hasMultiBatchEvidence: boolean;
  hasCounterExampleCheck: boolean;
  evidenceSnapshot: ExperimentEvidenceSnapshot | null;
  promotionRuleVersion: string | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
};

function mapRow(row: Record<string, unknown>): ExperienceRecord {
  const snapRaw = row.evidence_snapshot_json as string | null | undefined;
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    experimentId: (row.experiment_id as string | null) ?? null,
    title: String(row.title),
    body: String(row.body),
    status: row.status as ExperienceRecordStatus,
    knowledgeKind: (row.knowledge_kind as ExperienceKnowledgeKind | null) ??
      "observational_archive",
    reviewerId: (row.reviewer_id as string | null) ?? null,
    reviewNotes: (row.review_notes as string | null) ?? null,
    hasMultiBatchEvidence: Boolean(row.has_multi_batch_evidence),
    hasCounterExampleCheck: Boolean(row.has_counter_example_check),
    evidenceSnapshot: snapRaw
      ? (JSON.parse(snapRaw) as ExperimentEvidenceSnapshot)
      : null,
    promotionRuleVersion:
      (row.promotion_rule_version as string | null) ?? null,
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

/**
 * 收集实验对照/实验批次的杯测与曲线证据（非 demo、有效、批次匹配）。
 * 仅查证存在性与归属，不编造统计门槛。
 */
export function collectExperimentVerificationEvidence(
  db: DbHandle,
  experimentId: string,
  ownerId = LOCAL_OWNER_ID,
): Result<ExperimentEvidenceSnapshot> {
  const detail = getExperimentDetail(db, experimentId, ownerId);
  if (!detail) return err("NOT_FOUND", "找不到实验");

  const controlId = detail.experiment.controlRoastBatchId;
  const treatmentId = detail.experiment.treatmentRoastBatchId;
  const latestResult = detail.results[0] ?? null;

  const cuppingSessions = (
    db
      .prepare(
        `SELECT id, roast_batch_id, status, is_demo, total_score
         FROM cupping_sessions
         WHERE owner_id = ? AND roast_batch_id IN (?, ?)`,
      )
      .all(ownerId, controlId, treatmentId) as Record<string, unknown>[]
  ).map((r) => ({
    sessionId: String(r.id),
    roastBatchId: String(r.roast_batch_id),
    status: String(r.status),
    isDemo: Boolean(r.is_demo),
    totalScore:
      r.total_score == null ? null : Number(r.total_score),
  }));

  const curveRuns = (
    db
      .prepare(
        `SELECT r.id AS run_id, r.roast_batch_id, f.is_demo, f.sha256
         FROM curve_analysis_runs r
         JOIN roast_files f ON f.id = r.roast_file_id
         WHERE r.owner_id = ? AND r.roast_batch_id IN (?, ?)`,
      )
      .all(ownerId, controlId, treatmentId) as Record<string, unknown>[]
  ).map((r) => ({
    roastBatchId: String(r.roast_batch_id),
    runId: String(r.run_id),
    fileIsDemo: Boolean(r.is_demo),
    sha256: (r.sha256 as string | null) ?? null,
  }));

  return ok(
    evaluateExperimentVerificationEvidence({
      experimentId,
      controlBatchId: controlId,
      treatmentBatchId: treatmentId,
      declaredControlCuppingId:
        latestResult?.controlCuppingSessionId ?? null,
      declaredTreatmentCuppingId:
        latestResult?.treatmentCuppingSessionId ?? null,
      cuppingSessions,
      curveRuns,
    }),
  );
}

/** 从已完成实验归档经验（观察归档 ≠ 已验证知识 / 执行规则） */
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
  const batchCount = Math.max(2, linkCount || 2);

  return withTransaction(db, () => {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const title =
      input.title?.trim() || `经验：${detail.experiment.title}`;
    const body =
      input.body?.trim() ||
      detail.results[0]?.summary ||
      detail.experiment.hypothesis ||
      detail.experiment.title;

    db.prepare(
      `INSERT INTO experience_records
       (id, owner_id, experiment_id, title, body, status, knowledge_kind,
        reviewer_id, review_notes, has_multi_batch_evidence, has_counter_example_check,
        evidence_snapshot_json, promotion_rule_version, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'archived', 'observational_archive', NULL, NULL, ?, ?, NULL, NULL, ?, ?, ?)`,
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
    `UPDATE experience_records
     SET status = 'pending_review', knowledge_kind = 'observational_archive', updated_at = ?
     WHERE id = ?`,
  ).run(new Date().toISOString(), experienceId);
  return ok(getExperienceRecord(db, experienceId, ownerId)!);
}

/**
 * 人工审核晋升为已验证知识。
 * 缺有效杯测/曲线证据时拒绝，保持待核验；永不改执行参数。
 */
export function reviewExperiencePromotion(
  db: DbHandle,
  input: {
    experienceId: string;
    reviewerId: string;
    /** owner | manager；缺省 null 则拒绝晋升 */
    reviewerRole?: StudioRole | null;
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
       SET status = 'rejected', knowledge_kind = 'observational_archive',
           reviewer_id = ?, review_notes = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      input.reviewerId,
      input.reviewNotes ?? null,
      new Date().toISOString(),
      input.experienceId,
    );
    return ok(getExperienceRecord(db, input.experienceId, ownerId)!);
  }

  if (!row.experimentId) {
    return err("FORBIDDEN", "无关联实验，不可晋升为已验证知识");
  }

  const evidence = collectExperimentVerificationEvidence(
    db,
    row.experimentId,
    ownerId,
  );
  if (!evidence.ok) return evidence;

  const decision = evaluateExperiencePromotion({
    experienceId: row.id,
    status: row.status,
    reviewerId: input.reviewerId,
    reviewerRole: input.reviewerRole ?? null,
    wouldMutateExecutableParams: false,
    hasMultiBatchEvidence: row.hasMultiBatchEvidence,
    hasCounterExampleCheck: row.hasCounterExampleCheck,
    hasValidLinkedCuppingEvidence:
      evidence.value.hasValidLinkedCuppingEvidence,
    hasValidCurveEvidence: evidence.value.hasValidCurveEvidence,
    humanApproved: true,
  });
  if (!decision.ok) return decision;
  if (!decision.value.allowed) {
    // 保守：不改状态为 approved；可写入证据快照便于人工补齐
    db.prepare(
      `UPDATE experience_records
       SET evidence_snapshot_json = ?, promotion_rule_version = ?,
           review_notes = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      JSON.stringify(evidence.value),
      EXPERIENCE_PROMOTION_RULE_VERSION,
      input.reviewNotes ??
        `待核验：${decision.value.reasons.join("；")}`,
      new Date().toISOString(),
      input.experienceId,
    );
    return err(
      "FORBIDDEN",
      decision.value.reasons.join("；") || "不满足晋升条件，保持待核验",
    );
  }

  db.prepare(
    `UPDATE experience_records
     SET status = ?, knowledge_kind = ?, reviewer_id = ?, review_notes = ?,
         evidence_snapshot_json = ?, promotion_rule_version = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    decision.value.resultingStatus,
    decision.value.knowledgeKind,
    input.reviewerId,
    input.reviewNotes ?? decision.value.reasons.join("；"),
    JSON.stringify(evidence.value),
    decision.value.ruleVersion,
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
    reviewerRole: "owner",
    wouldMutateExecutableParams: true,
    hasMultiBatchEvidence: true,
    hasCounterExampleCheck: true,
    hasValidLinkedCuppingEvidence: true,
    hasValidCurveEvidence: true,
    humanApproved: true,
  });
  if (decision.ok) {
    return err("CONFLICT", "预期应拒绝改执行参数");
  }
  return ok(true);
}

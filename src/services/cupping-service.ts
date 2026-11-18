import type { DatabaseSync } from "node:sqlite";
import {
  DEFAULT_CUPPING_ATTRIBUTES,
  type CuppingAttributeDef,
  type CuppingQualityDecision,
  type CuppingSessionStatus,
  canApplyRoastedQualityChange,
  qualityStatusFromDecision,
  validateCuppingScores,
} from "@/domain/cupping";
import type { QualityStatus } from "@/domain/types";
import { err, ok, type Result } from "@/domain/result";
import { withTransaction, type DbHandle } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";
import { DEMO_LABEL } from "@/data/demo";
import { invalidateSnapshotsForBatch } from "@/services/analysis-snapshot-store";

export type CuppingTemplateVersion = {
  id: string;
  templateId: string;
  templateName: string;
  versionLabel: string;
  attributes: CuppingAttributeDef[];
  isActive: boolean;
  isDemo: boolean;
  createdAt: string;
};

export type CuppingScore = {
  attributeKey: string;
  score: number;
};

export type CuppingObservation = {
  id: string;
  kind: string;
  label: string;
  note: string | null;
  createdAt: string;
};

export type CuppingSession = {
  id: string;
  ownerId: string;
  roastedLotId: string;
  roastBatchId: string;
  templateVersionId: string;
  status: CuppingSessionStatus;
  cupperName: string | null;
  roastDays: number | null;
  brewNotes: string | null;
  totalScore: number | null;
  qualityDecision: CuppingQualityDecision | null;
  qualityApplied: boolean;
  previousQualityStatus: QualityStatus | null;
  appliedQualityStatus: QualityStatus | null;
  isDemo: boolean;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CuppingSessionDetail = {
  session: CuppingSession;
  scores: CuppingScore[];
  observations: CuppingObservation[];
  roastedLotCode: string;
  roastBatchCode: string;
  roastedQualityStatus: QualityStatus;
  template: CuppingTemplateVersion;
};

function mapSession(row: Record<string, unknown>): CuppingSession {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    roastedLotId: String(row.roasted_lot_id),
    roastBatchId: String(row.roast_batch_id),
    templateVersionId: String(row.template_version_id),
    status: row.status as CuppingSessionStatus,
    cupperName: (row.cupper_name as string | null) ?? null,
    roastDays: row.roast_days == null ? null : Number(row.roast_days),
    brewNotes: (row.brew_notes as string | null) ?? null,
    totalScore: row.total_score == null ? null : Number(row.total_score),
    qualityDecision:
      (row.quality_decision as CuppingQualityDecision | null) ?? null,
    qualityApplied: Boolean(row.quality_applied),
    previousQualityStatus:
      (row.previous_quality_status as QualityStatus | null) ?? null,
    appliedQualityStatus:
      (row.applied_quality_status as QualityStatus | null) ?? null,
    isDemo: Boolean(row.is_demo),
    submittedAt: (row.submitted_at as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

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

/** 确保本地有一份可标注演示杯测模板 v1。 */
export function ensureDefaultCuppingTemplate(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): CuppingTemplateVersion {
  const existing = db
    .prepare(
      `SELECT v.*, t.name AS template_name, t.is_demo
       FROM cupping_template_versions v
       JOIN cupping_templates t ON t.id = v.template_id
       WHERE t.owner_id = ? AND v.is_active = 1
       ORDER BY v.created_at ASC LIMIT 1`,
    )
    .get(ownerId) as Record<string, unknown> | undefined;
  if (existing) {
    return {
      id: String(existing.id),
      templateId: String(existing.template_id),
      templateName: String(existing.template_name),
      versionLabel: String(existing.version_label),
      attributes: JSON.parse(String(existing.attributes_json)) as CuppingAttributeDef[],
      isActive: Boolean(existing.is_active),
      isDemo: Boolean(existing.is_demo),
      createdAt: String(existing.created_at),
    };
  }

  const now = new Date().toISOString();
  const templateId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO cupping_templates
     (id, owner_id, name, description, is_demo, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)`,
  ).run(
    templateId,
    ownerId,
    `工作室默认杯测模板（${DEMO_LABEL}）`,
    "可配置维度；非工作室最终官方评分表。缺陷标签仅作观察。",
    now,
    now,
  );
  db.prepare(
    `INSERT INTO cupping_template_versions
     (id, template_id, version_label, attributes_json, is_active, created_at)
     VALUES (?, ?, ?, ?, 1, ?)`,
  ).run(
    versionId,
    templateId,
    "v1",
    JSON.stringify(DEFAULT_CUPPING_ATTRIBUTES),
    now,
  );
  return {
    id: versionId,
    templateId,
    templateName: `工作室默认杯测模板（${DEMO_LABEL}）`,
    versionLabel: "v1",
    attributes: DEFAULT_CUPPING_ATTRIBUTES,
    isActive: true,
    isDemo: true,
    createdAt: now,
  };
}

export function listActiveTemplateVersions(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): CuppingTemplateVersion[] {
  ensureDefaultCuppingTemplate(db, ownerId);
  const rows = db
    .prepare(
      `SELECT v.*, t.name AS template_name, t.is_demo
       FROM cupping_template_versions v
       JOIN cupping_templates t ON t.id = v.template_id
       WHERE t.owner_id = ? AND v.is_active = 1
       ORDER BY t.name ASC, v.created_at DESC`,
    )
    .all(ownerId) as Record<string, unknown>[];
  return rows.map((existing) => ({
    id: String(existing.id),
    templateId: String(existing.template_id),
    templateName: String(existing.template_name),
    versionLabel: String(existing.version_label),
    attributes: JSON.parse(String(existing.attributes_json)) as CuppingAttributeDef[],
    isActive: Boolean(existing.is_active),
    isDemo: Boolean(existing.is_demo),
    createdAt: String(existing.created_at),
  }));
}

export function listCuppingSessions(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): Array<{
  session: CuppingSession;
  roastedLotCode: string;
  roastBatchCode: string;
}> {
  ensureDefaultCuppingTemplate(db, ownerId);
  const rows = db
    .prepare(
      `SELECT s.*, rl.lot_code AS roasted_lot_code, rb.batch_code AS roast_batch_code
       FROM cupping_sessions s
       JOIN roasted_lots rl ON rl.id = s.roasted_lot_id
       JOIN roast_batches rb ON rb.id = s.roast_batch_id
       WHERE s.owner_id = ?
       ORDER BY s.created_at DESC`,
    )
    .all(ownerId) as Record<string, unknown>[];
  return rows.map((row) => ({
    session: mapSession(row),
    roastedLotCode: String(row.roasted_lot_code),
    roastBatchCode: String(row.roast_batch_code),
  }));
}

export function getCuppingSessionDetail(
  db: DbHandle,
  sessionId: string,
  ownerId = LOCAL_OWNER_ID,
): CuppingSessionDetail | null {
  const row = db
    .prepare(
      `SELECT s.*, rl.lot_code AS roasted_lot_code, rl.quality_status AS roasted_quality_status,
              rb.batch_code AS roast_batch_code
       FROM cupping_sessions s
       JOIN roasted_lots rl ON rl.id = s.roasted_lot_id
       JOIN roast_batches rb ON rb.id = s.roast_batch_id
       WHERE s.id = ? AND s.owner_id = ?`,
    )
    .get(sessionId, ownerId) as Record<string, unknown> | undefined;
  if (!row) return null;

  const version = db
    .prepare(
      `SELECT v.*, t.name AS template_name, t.is_demo
       FROM cupping_template_versions v
       JOIN cupping_templates t ON t.id = v.template_id
       WHERE v.id = ?`,
    )
    .get(String(row.template_version_id)) as Record<string, unknown> | undefined;
  if (!version) return null;

  const scores = (
    db
      .prepare(
        `SELECT attribute_key, score FROM cupping_scores WHERE session_id = ?`,
      )
      .all(sessionId) as Record<string, unknown>[]
  ).map((s) => ({
    attributeKey: String(s.attribute_key),
    score: Number(s.score),
  }));

  const observations = (
    db
      .prepare(
        `SELECT id, kind, label, note, created_at FROM cupping_observations
         WHERE session_id = ? ORDER BY created_at ASC`,
      )
      .all(sessionId) as Record<string, unknown>[]
  ).map((o) => ({
    id: String(o.id),
    kind: String(o.kind),
    label: String(o.label),
    note: (o.note as string | null) ?? null,
    createdAt: String(o.created_at),
  }));

  return {
    session: mapSession(row),
    scores,
    observations,
    roastedLotCode: String(row.roasted_lot_code),
    roastBatchCode: String(row.roast_batch_code),
    roastedQualityStatus: row.roasted_quality_status as QualityStatus,
    template: {
      id: String(version.id),
      templateId: String(version.template_id),
      templateName: String(version.template_name),
      versionLabel: String(version.version_label),
      attributes: JSON.parse(String(version.attributes_json)) as CuppingAttributeDef[],
      isActive: Boolean(version.is_active),
      isDemo: Boolean(version.is_demo),
      createdAt: String(version.created_at),
    },
  };
}

export function listRoastedLotsForCupping(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): Array<{
  id: string;
  lotCode: string;
  roastBatchId: string;
  roastBatchCode: string;
  qualityStatus: QualityStatus;
  onHandGrams: number;
}> {
  const rows = db
    .prepare(
      `SELECT rl.*, rb.batch_code
       FROM roasted_lots rl
       JOIN roast_batches rb ON rb.id = rl.roast_batch_id
       WHERE rl.owner_id = ?
       ORDER BY rl.created_at DESC`,
    )
    .all(ownerId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    lotCode: String(r.lot_code),
    roastBatchId: String(r.roast_batch_id),
    roastBatchCode: String(r.batch_code),
    qualityStatus: r.quality_status as QualityStatus,
    onHandGrams: Number(r.on_hand_grams),
  }));
}

export function createCuppingSession(
  db: DbHandle,
  input: {
    roastedLotId: string;
    templateVersionId?: string;
    cupperName?: string;
    roastDays?: number | null;
    brewNotes?: string | null;
    isDemo?: boolean;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<CuppingSession> {
  const lot = db
    .prepare(`SELECT * FROM roasted_lots WHERE id = ? AND owner_id = ?`)
    .get(input.roastedLotId, ownerId) as Record<string, unknown> | undefined;
  if (!lot) return err("NOT_FOUND", "找不到熟豆批次");

  const template =
    input.templateVersionId != null
      ? listActiveTemplateVersions(db, ownerId).find(
          (t) => t.id === input.templateVersionId,
        )
      : ensureDefaultCuppingTemplate(db, ownerId);
  if (!template) return err("NOT_FOUND", "找不到杯测模板版本");

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO cupping_sessions
     (id, owner_id, roasted_lot_id, roast_batch_id, template_version_id, status,
      cupper_name, roast_days, brew_notes, is_demo, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    ownerId,
    input.roastedLotId,
    String(lot.roast_batch_id),
    template.id,
    input.cupperName ?? null,
    input.roastDays ?? null,
    input.brewNotes ?? null,
    input.isDemo ? 1 : 0,
    now,
    now,
  );
  const row = db
    .prepare(`SELECT * FROM cupping_sessions WHERE id = ?`)
    .get(id) as Record<string, unknown>;
  return ok(mapSession(row));
}

export function saveCuppingDraft(
  db: DbHandle,
  input: {
    sessionId: string;
    cupperName?: string | null;
    roastDays?: number | null;
    brewNotes?: string | null;
    scores: Array<{ attributeKey: string; score: number }>;
    observations?: Array<{ kind?: string; label: string; note?: string | null }>;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<CuppingSessionDetail> {
  const detail = getCuppingSessionDetail(db, input.sessionId, ownerId);
  if (!detail) return err("NOT_FOUND", "找不到杯测会话");
  if (detail.session.status === "submitted") {
    return err("CONFLICT", "已提交的杯测不可再改草稿评分");
  }

  const validated = validateCuppingScores(detail.template.attributes, input.scores);
  if (!validated.ok) return validated;

  return withTransaction(db, () => {
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE cupping_sessions
       SET cupper_name = ?, roast_days = ?, brew_notes = ?, total_score = ?,
           status = 'scored', updated_at = ?
       WHERE id = ? AND owner_id = ?`,
    ).run(
      input.cupperName ?? detail.session.cupperName,
      input.roastDays ?? detail.session.roastDays,
      input.brewNotes ?? detail.session.brewNotes,
      validated.value.total,
      now,
      input.sessionId,
      ownerId,
    );
    db.prepare(`DELETE FROM cupping_scores WHERE session_id = ?`).run(
      input.sessionId,
    );
    const insertScore = db.prepare(
      `INSERT INTO cupping_scores (id, session_id, attribute_key, score)
       VALUES (?, ?, ?, ?)`,
    );
    for (const [key, score] of Object.entries(validated.value.byKey)) {
      insertScore.run(crypto.randomUUID(), input.sessionId, key, score);
    }

    if (input.observations) {
      db.prepare(`DELETE FROM cupping_observations WHERE session_id = ?`).run(
        input.sessionId,
      );
      const insertObs = db.prepare(
        `INSERT INTO cupping_observations (id, session_id, kind, label, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      for (const obs of input.observations) {
        if (!obs.label.trim()) continue;
        insertObs.run(
          crypto.randomUUID(),
          input.sessionId,
          obs.kind ?? "defect",
          obs.label.trim(),
          obs.note ?? null,
          now,
        );
      }
    }

    invalidateSnapshotsForBatch(
      db,
      detail.session.roastBatchId,
      ["cupping_changed"],
      ownerId,
    );

    const next = getCuppingSessionDetail(db, input.sessionId, ownerId);
    if (!next) throw new Error("session missing after save");
    return ok(next);
  });
}

export function submitCuppingSession(
  db: DbHandle,
  input: {
    sessionId: string;
    qualityDecision: CuppingQualityDecision;
    /** 必须为 true 才会改写 roasted_lots.quality_status */
    confirmInventoryQualityChange: boolean;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<CuppingSessionDetail> {
  const detail = getCuppingSessionDetail(db, input.sessionId, ownerId);
  if (!detail) return err("NOT_FOUND", "找不到杯测会话");
  if (detail.session.status === "submitted") {
    return err("CONFLICT", "杯测已提交");
  }
  if (detail.scores.length === 0) {
    return err("INVALID_INPUT", "请先保存评分再提交");
  }

  const nextStatus = qualityStatusFromDecision(input.qualityDecision);
  const shouldChange =
    nextStatus != null && nextStatus !== detail.roastedQualityStatus;

  if (shouldChange) {
    const gate = canApplyRoastedQualityChange({
      from: detail.roastedQualityStatus,
      to: nextStatus,
      confirmInventoryQualityChange: input.confirmInventoryQualityChange,
      // 本次提交含评分即视为杯测完成；否则不允许放行
      cuppingComplete: detail.scores.length > 0,
    });
    if (!gate.ok) return gate;
  } else if (
    nextStatus != null &&
    !input.confirmInventoryQualityChange &&
    nextStatus === detail.roastedQualityStatus
  ) {
    // 状态相同也要求显式确认语义：允许不勾选
  }

  return withTransaction(db, () => {
    const now = new Date().toISOString();
    let applied = false;
    let previous: QualityStatus | null = null;
    let appliedStatus: QualityStatus | null = null;

    if (shouldChange && nextStatus) {
      previous = detail.roastedQualityStatus;
      appliedStatus = nextStatus;
      db.prepare(
        `UPDATE roasted_lots SET quality_status = ?, updated_at = ? WHERE id = ?`,
      ).run(nextStatus, now, detail.session.roastedLotId);
      applied = true;
      writeAudit(db, "roasted_lot.quality_change", "roasted_lot", detail.session.roastedLotId, {
        from: previous,
        to: nextStatus,
        cuppingSessionId: input.sessionId,
        decision: input.qualityDecision,
      });
    }

    db.prepare(
      `UPDATE cupping_sessions
       SET status = 'submitted', quality_decision = ?, quality_applied = ?,
           previous_quality_status = ?, applied_quality_status = ?,
           submitted_at = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      input.qualityDecision,
      applied ? 1 : 0,
      previous,
      appliedStatus,
      now,
      now,
      input.sessionId,
    );

    writeAudit(db, "cupping.submit", "cupping_session", input.sessionId, {
      qualityDecision: input.qualityDecision,
      qualityApplied: applied,
      totalScore: detail.session.totalScore,
    });

    invalidateSnapshotsForBatch(
      db,
      detail.session.roastBatchId,
      ["cupping_changed"],
      ownerId,
    );

    const next = getCuppingSessionDetail(db, input.sessionId, ownerId);
    if (!next) throw new Error("session missing after submit");
    return ok(next);
  });
}

export type BatchCompareRow = {
  roastBatchId: string;
  batchCode: string;
  status: string;
  plannedInputGrams: number | null;
  roastedLotCode: string | null;
  qualityStatus: QualityStatus | null;
  latestCuppingTotal: number | null;
  latestCuppingDecision: string | null;
};

export function compareRoastBatches(
  db: DbHandle,
  batchIds: string[],
  ownerId = LOCAL_OWNER_ID,
): Result<BatchCompareRow[]> {
  const unique = [...new Set(batchIds.filter(Boolean))];
  if (unique.length < 2) {
    return err("INVALID_INPUT", "批次比较至少选择 2 个烘焙批次");
  }
  if (unique.length > 6) {
    return err("INVALID_INPUT", "一次最多比较 6 个批次");
  }

  const rows: BatchCompareRow[] = [];
  for (const id of unique) {
    const batch = db
      .prepare(
        `SELECT * FROM roast_batches WHERE id = ? AND owner_id = ?`,
      )
      .get(id, ownerId) as Record<string, unknown> | undefined;
    if (!batch) return err("NOT_FOUND", `找不到烘焙批次 ${id}`);

    const lot = batch.roasted_lot_id
      ? (db
          .prepare(`SELECT * FROM roasted_lots WHERE id = ?`)
          .get(String(batch.roasted_lot_id)) as Record<string, unknown> | undefined)
      : undefined;

    // 已评分 / 已提交均计入「最近杯测」；草稿不计分
    const cupping = db
      .prepare(
        `SELECT total_score, quality_decision FROM cupping_sessions
         WHERE roast_batch_id = ? AND owner_id = ?
           AND status IN ('scored', 'submitted')
         ORDER BY COALESCE(submitted_at, updated_at, created_at) DESC
         LIMIT 1`,
      )
      .get(id, ownerId) as Record<string, unknown> | undefined;

    rows.push({
      roastBatchId: id,
      batchCode: String(batch.batch_code),
      status: String(batch.status),
      plannedInputGrams:
        batch.planned_input_grams == null
          ? null
          : Number(batch.planned_input_grams),
      roastedLotCode: lot ? String(lot.lot_code) : null,
      qualityStatus: lot ? (lot.quality_status as QualityStatus) : null,
      latestCuppingTotal:
        cupping?.total_score == null ? null : Number(cupping.total_score),
      latestCuppingDecision:
        (cupping?.quality_decision as string | null) ?? null,
    });
  }
  return ok(rows);
}

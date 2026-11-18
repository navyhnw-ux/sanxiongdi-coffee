import type { DatabaseSync } from "node:sqlite";
import {
  assertDistinctBatches,
  type ExperimentStatus,
  type ExperimentVariable,
  validateSinglePrimaryVariable,
} from "@/domain/experiment";
import { err, ok, type Result } from "@/domain/result";
import { withTransaction, type DbHandle } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";

export type RoastExperiment = {
  id: string;
  ownerId: string;
  code: string;
  title: string;
  hypothesis: string | null;
  status: ExperimentStatus;
  controlRoastBatchId: string;
  treatmentRoastBatchId: string;
  primaryVariableName: string | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ExperimentDetail = {
  experiment: RoastExperiment;
  variables: Array<ExperimentVariable & { id: string; isPrimary: boolean }>;
  results: Array<{
    id: string;
    summary: string;
    outcome: string | null;
    controlCuppingSessionId: string | null;
    treatmentCuppingSessionId: string | null;
    createdAt: string;
  }>;
  batchLinks: Array<{
    id: string;
    roastBatchId: string;
    batchCode: string;
    role: "control" | "treatment" | "replicate" | "counterexample";
    notes: string | null;
  }>;
  confounders: Array<{ id: string; name: string; notes: string | null }>;
  counterexamples: Array<{
    id: string;
    summary: string;
    roastBatchId: string | null;
    createdAt: string;
  }>;
  controlBatchCode: string;
  treatmentBatchCode: string;
};

function mapExperiment(row: Record<string, unknown>): RoastExperiment {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    code: String(row.code),
    title: String(row.title),
    hypothesis: (row.hypothesis as string | null) ?? null,
    status: row.status as ExperimentStatus,
    controlRoastBatchId: String(row.control_roast_batch_id),
    treatmentRoastBatchId: String(row.treatment_roast_batch_id),
    primaryVariableName: (row.primary_variable_name as string | null) ?? null,
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function requireBatch(
  db: DatabaseSync,
  batchId: string,
  ownerId: string,
): Result<{ id: string; batchCode: string }> {
  const row = db
    .prepare(`SELECT id, batch_code FROM roast_batches WHERE id = ? AND owner_id = ?`)
    .get(batchId, ownerId) as { id: string; batch_code: string } | undefined;
  if (!row) return err("NOT_FOUND", `找不到烘焙批次 ${batchId}`);
  return ok({ id: row.id, batchCode: row.batch_code });
}

export function listExperiments(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): Array<{
  experiment: RoastExperiment;
  controlBatchCode: string;
  treatmentBatchCode: string;
}> {
  const rows = db
    .prepare(
      `SELECT e.*,
              c.batch_code AS control_batch_code,
              t.batch_code AS treatment_batch_code
       FROM roast_experiments e
       JOIN roast_batches c ON c.id = e.control_roast_batch_id
       JOIN roast_batches t ON t.id = e.treatment_roast_batch_id
       WHERE e.owner_id = ?
       ORDER BY e.created_at DESC`,
    )
    .all(ownerId) as Record<string, unknown>[];
  return rows.map((row) => ({
    experiment: mapExperiment(row),
    controlBatchCode: String(row.control_batch_code),
    treatmentBatchCode: String(row.treatment_batch_code),
  }));
}

export function getExperimentDetail(
  db: DbHandle,
  experimentId: string,
  ownerId = LOCAL_OWNER_ID,
): ExperimentDetail | null {
  const row = db
    .prepare(
      `SELECT e.*,
              c.batch_code AS control_batch_code,
              t.batch_code AS treatment_batch_code
       FROM roast_experiments e
       JOIN roast_batches c ON c.id = e.control_roast_batch_id
       JOIN roast_batches t ON t.id = e.treatment_roast_batch_id
       WHERE e.id = ? AND e.owner_id = ?`,
    )
    .get(experimentId, ownerId) as Record<string, unknown> | undefined;
  if (!row) return null;

  const variables = (
    db
      .prepare(
        `SELECT * FROM experiment_variables WHERE experiment_id = ? ORDER BY is_primary DESC, name ASC`,
      )
      .all(experimentId) as Record<string, unknown>[]
  ).map((v) => ({
    id: String(v.id),
    name: String(v.name),
    controlValue: String(v.control_value),
    treatmentValue: String(v.treatment_value),
    unit: (v.unit as string | null) ?? null,
    isPrimary: Boolean(v.is_primary),
  }));

  const results = (
    db
      .prepare(
        `SELECT * FROM experiment_results WHERE experiment_id = ? ORDER BY created_at DESC`,
      )
      .all(experimentId) as Record<string, unknown>[]
  ).map((r) => ({
    id: String(r.id),
    summary: String(r.summary),
    outcome: (r.outcome as string | null) ?? null,
    controlCuppingSessionId:
      (r.control_cupping_session_id as string | null) ?? null,
    treatmentCuppingSessionId:
      (r.treatment_cupping_session_id as string | null) ?? null,
    createdAt: String(r.created_at),
  }));

  const batchLinks = (
    db
      .prepare(
        `SELECT l.*, b.batch_code
         FROM experiment_batch_links l
         JOIN roast_batches b ON b.id = l.roast_batch_id
         WHERE l.experiment_id = ?
         ORDER BY l.role ASC`,
      )
      .all(experimentId) as Record<string, unknown>[]
  ).map((l) => ({
    id: String(l.id),
    roastBatchId: String(l.roast_batch_id),
    batchCode: String(l.batch_code),
    role: l.role as ExperimentDetail["batchLinks"][number]["role"],
    notes: (l.notes as string | null) ?? null,
  }));

  const confounders = (
    db
      .prepare(
        `SELECT * FROM experiment_confounders WHERE experiment_id = ? ORDER BY created_at ASC`,
      )
      .all(experimentId) as Record<string, unknown>[]
  ).map((c) => ({
    id: String(c.id),
    name: String(c.name),
    notes: (c.notes as string | null) ?? null,
  }));

  const counterexamples = (
    db
      .prepare(
        `SELECT * FROM experiment_counterexamples WHERE experiment_id = ? ORDER BY created_at DESC`,
      )
      .all(experimentId) as Record<string, unknown>[]
  ).map((c) => ({
    id: String(c.id),
    summary: String(c.summary),
    roastBatchId: (c.roast_batch_id as string | null) ?? null,
    createdAt: String(c.created_at),
  }));

  return {
    experiment: mapExperiment(row),
    variables,
    results,
    batchLinks,
    confounders,
    counterexamples,
    controlBatchCode: String(row.control_batch_code),
    treatmentBatchCode: String(row.treatment_batch_code),
  };
}

export function createExperiment(
  db: DbHandle,
  input: {
    code: string;
    title: string;
    hypothesis?: string | null;
    controlRoastBatchId: string;
    treatmentRoastBatchId: string;
    variables: ExperimentVariable[];
    isDemo?: boolean;
    /** 额外重复/对照批次（人工指定） */
    replicateBatchIds?: string[];
    confounders?: Array<{ name: string; notes?: string | null }>;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<ExperimentDetail> {
  const distinct = assertDistinctBatches(
    input.controlRoastBatchId,
    input.treatmentRoastBatchId,
  );
  if (!distinct.ok) return distinct;

  const primary = validateSinglePrimaryVariable(input.variables);
  if (!primary.ok) return primary;

  const control = requireBatch(db, input.controlRoastBatchId, ownerId);
  if (!control.ok) return control;
  const treatment = requireBatch(db, input.treatmentRoastBatchId, ownerId);
  if (!treatment.ok) return treatment;

  if (!input.code.trim() || !input.title.trim()) {
    return err("INVALID_INPUT", "实验编号与标题不能为空");
  }

  return withTransaction(db, () => {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    try {
      db.prepare(
        `INSERT INTO roast_experiments
         (id, owner_id, code, title, hypothesis, status,
          control_roast_batch_id, treatment_roast_batch_id,
          primary_variable_name, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'planned', ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        ownerId,
        input.code.trim(),
        input.title.trim(),
        input.hypothesis ?? null,
        input.controlRoastBatchId,
        input.treatmentRoastBatchId,
        primary.value.name,
        input.isDemo ? 1 : 0,
        now,
        now,
      );
    } catch {
      return err("CONFLICT", "实验编号已存在");
    }

    const insertVar = db.prepare(
      `INSERT INTO experiment_variables
       (id, experiment_id, name, control_value, treatment_value, unit, is_primary)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const v of input.variables) {
      insertVar.run(
        crypto.randomUUID(),
        id,
        v.name.trim(),
        v.controlValue,
        v.treatmentValue,
        v.unit ?? null,
        v.name === primary.value.name ? 1 : 0,
      );
    }

    const insertLink = db.prepare(
      `INSERT INTO experiment_batch_links
       (id, experiment_id, roast_batch_id, role, notes)
       VALUES (?, ?, ?, ?, NULL)`,
    );
    insertLink.run(
      crypto.randomUUID(),
      id,
      input.controlRoastBatchId,
      "control",
    );
    insertLink.run(
      crypto.randomUUID(),
      id,
      input.treatmentRoastBatchId,
      "treatment",
    );
    for (const rid of input.replicateBatchIds ?? []) {
      if (
        rid === input.controlRoastBatchId ||
        rid === input.treatmentRoastBatchId
      ) {
        continue;
      }
      const batch = requireBatch(db, rid, ownerId);
      if (!batch.ok) return batch;
      insertLink.run(crypto.randomUUID(), id, rid, "replicate");
    }

    const insertConf = db.prepare(
      `INSERT INTO experiment_confounders
       (id, experiment_id, name, notes, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    );
    for (const c of input.confounders ?? []) {
      if (!c.name.trim()) continue;
      insertConf.run(
        crypto.randomUUID(),
        id,
        c.name.trim(),
        c.notes ?? null,
        now,
      );
    }

    const detail = getExperimentDetail(db, id, ownerId);
    if (!detail) throw new Error("experiment missing");
    return ok(detail);
  });
}

export function completeExperiment(
  db: DbHandle,
  input: {
    experimentId: string;
    summary: string;
    outcome?: string | null;
    controlCuppingSessionId?: string | null;
    treatmentCuppingSessionId?: string | null;
    counterexamples?: Array<{
      summary: string;
      roastBatchId?: string | null;
    }>;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<ExperimentDetail> {
  const detail = getExperimentDetail(db, input.experimentId, ownerId);
  if (!detail) return err("NOT_FOUND", "找不到实验");
  if (detail.experiment.status === "cancelled") {
    return err("CONFLICT", "已取消的实验不能完成");
  }
  if (!input.summary.trim()) {
    return err("INVALID_INPUT", "请填写结果摘要");
  }

  return withTransaction(db, () => {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO experiment_results
       (id, experiment_id, summary, control_cupping_session_id,
        treatment_cupping_session_id, outcome, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      input.experimentId,
      input.summary.trim(),
      input.controlCuppingSessionId ?? null,
      input.treatmentCuppingSessionId ?? null,
      input.outcome ?? null,
      now,
    );

    const insertCx = db.prepare(
      `INSERT INTO experiment_counterexamples
       (id, experiment_id, summary, roast_batch_id, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    );
    for (const cx of input.counterexamples ?? []) {
      if (!cx.summary.trim()) continue;
      if (cx.roastBatchId) {
        const b = requireBatch(db, cx.roastBatchId, ownerId);
        if (!b.ok) return b;
      }
      insertCx.run(
        crypto.randomUUID(),
        input.experimentId,
        cx.summary.trim(),
        cx.roastBatchId ?? null,
        now,
      );
    }

    db.prepare(
      `UPDATE roast_experiments SET status = 'completed', updated_at = ? WHERE id = ?`,
    ).run(now, input.experimentId);

    const next = getExperimentDetail(db, input.experimentId, ownerId);
    if (!next) throw new Error("experiment missing");
    return ok(next);
  });
}

export function addExperimentConfounder(
  db: DbHandle,
  input: { experimentId: string; name: string; notes?: string | null },
  ownerId = LOCAL_OWNER_ID,
): Result<ExperimentDetail> {
  const detail = getExperimentDetail(db, input.experimentId, ownerId);
  if (!detail) return err("NOT_FOUND", "找不到实验");
  if (!input.name.trim()) return err("INVALID_INPUT", "混杂因素名称不能为空");
  db.prepare(
    `INSERT INTO experiment_confounders
     (id, experiment_id, name, notes, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(
    crypto.randomUUID(),
    input.experimentId,
    input.name.trim(),
    input.notes ?? null,
    new Date().toISOString(),
  );
  return ok(getExperimentDetail(db, input.experimentId, ownerId)!);
}

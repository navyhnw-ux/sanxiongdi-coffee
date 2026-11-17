import type { DatabaseSync } from "node:sqlite";
import {
  buildRecommendations,
  diagnoseSuggestionDataQuality,
  evaluateSampleGate,
  rankSimilarBatches,
  SUGGESTION_DISCLAIMER,
  SUGGESTION_RULE_VERSION,
  summarizeSuggestionOpenness,
  type BatchFingerprint,
  type DataQualityDiagnosis,
  type RoastRecommendation,
  type SimilarBatchMatch,
  type SuggestionSampleGate,
  DEFAULT_SUGGESTION_SAMPLE_GATE,
} from "@/domain/suggestion";
import {
  buildAnalysisInputSnapshot,
  type AnalysisInputSnapshot,
} from "@/domain/analysis-snapshot";
import {
  assignEvidenceLevel,
  type EvidenceLevelResult,
} from "@/domain/evidence-level";
import {
  dedupeSampleEntities,
  evaluateSampleEligibility,
  SAMPLE_ELIGIBILITY_RULE_VERSION,
  sampleEntityKey,
} from "@/domain/sample-eligibility";
import { err, ok, type Result } from "@/domain/result";
import type { PhaseMetrics } from "@/domain/types";
import type { CurveValidationReport } from "@/domain/curve-validation";
import { withTransaction, type DbHandle } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";
import { getLatestCurveRun } from "@/services/curve-service";
import { persistAnalysisSnapshot } from "@/services/analysis-snapshot-store";

export type SuggestionReport = {
  roastBatchId: string;
  batchCode: string;
  machineId: string | null;
  machineName: string | null;
  ruleVersion: string;
  disclaimer: string;
  generatedAt: string;
  subject: BatchFingerprint;
  dataQuality: DataQualityDiagnosis;
  similarBatches: SimilarBatchMatch[];
  recommendations: RoastRecommendation[];
  sampleGate: ReturnType<typeof evaluateSampleGate>;
  openness: ReturnType<typeof summarizeSuggestionOpenness>;
  /** 规则写入的证据等级（非模型 confidence） */
  evidenceLevel: EvidenceLevelResult;
  /** 本次分析输入快照（可复算追溯） */
  analysisSnapshot: AnalysisInputSnapshot;
  /** 试验能力：永不自动写生产参数 */
  autoApplyForbidden: true;
  isDemoContext: boolean;
  /** AI 解释默认未启用自主研究；无配置时前端应明示 */
  aiExplain: {
    autonomousResearchEnabled: false;
    requiresConfiguration: true;
  };
};

export type SuggestionRunRecord = {
  id: string;
  ownerId: string;
  roastBatchId: string;
  ruleVersion: string;
  isDemo: boolean;
  createdAt: string;
  report: SuggestionReport;
};

function loadFingerprint(
  db: DatabaseSync,
  batchId: string,
  ownerId: string,
): Result<BatchFingerprint & { machineName: string | null }> {
  const batch = db
    .prepare(
      `SELECT b.*, m.name AS machine_name
       FROM roast_batches b
       LEFT JOIN roaster_machines m ON m.id = b.machine_id
       WHERE b.id = ? AND b.owner_id = ?`,
    )
    .get(batchId, ownerId) as Record<string, unknown> | undefined;
  if (!batch) return err("NOT_FOUND", `找不到烘焙批次 ${batchId}`);

  const greenLots = (
    db
      .prepare(
        `SELECT green_bean_lot_id FROM roast_batch_inputs WHERE roast_batch_id = ?`,
      )
      .all(batchId) as Array<{ green_bean_lot_id: string }>
  ).map((r) => r.green_bean_lot_id);

  const events = db
    .prepare(
      `SELECT event_type, source FROM roast_batch_events WHERE roast_batch_id = ?`,
    )
    .all(batchId) as Array<{ event_type: string; source: string }>;

  const eventTypes = [...new Set(events.map((e) => e.event_type))];
  const confirmedFcs = events.some(
    (e) => e.event_type === "fcs" && e.source === "manual",
  );

  const curve = getLatestCurveRun(db, batchId, ownerId);
  let qualityLabel: CurveValidationReport["qualityLabel"] | null = null;
  let qualityNotes: string[] = [];
  let phaseMetrics: PhaseMetrics | null = null;
  let hasGasOrAirflowEvents = false;

  if (curve) {
    qualityLabel = curve.qualityReport.qualityLabel;
    qualityNotes = [...curve.qualityReport.notes];
    phaseMetrics = curve.phaseMetrics;
    hasGasOrAirflowEvents = curve.samples.some(
      (s) =>
        (s.gasValue != null && Number.isFinite(s.gasValue)) ||
        (s.airflowValue != null && Number.isFinite(s.airflowValue)),
    );
    for (const ev of curve.importedEvents) {
      if (!eventTypes.includes(ev.type)) eventTypes.push(ev.type);
    }
    if (
      !confirmedFcs &&
      curve.importedEvents.some(
        (e) => e.type === "fcs" && e.source === "manual",
      )
    ) {
      // importedEvents with manual source still count if stored that way
    }
  }

  const cuppingRows = db
    .prepare(
      `SELECT total_score, cupper_name FROM cupping_sessions
       WHERE roast_batch_id = ? AND owner_id = ?
         AND status IN ('scored', 'submitted')`,
    )
    .all(batchId, ownerId) as Array<{
    total_score: number | null;
    cupper_name: string | null;
  }>;

  const scores = cuppingRows
    .map((r) => r.total_score)
    .filter((v): v is number => v != null && Number.isFinite(v));
  const scorers = new Set(
    cuppingRows.map((r) => r.cupper_name).filter((n): n is string => !!n),
  );

  // 演示标记：曲线文件或杯测会话任一为 demo
  const demoCurve = db
    .prepare(
      `SELECT 1 AS x FROM roast_files WHERE roast_batch_id = ? AND is_demo = 1 LIMIT 1`,
    )
    .get(batchId) as { x: number } | undefined;
  const demoCupping = db
    .prepare(
      `SELECT 1 AS x FROM cupping_sessions WHERE roast_batch_id = ? AND is_demo = 1 LIMIT 1`,
    )
    .get(batchId) as { x: number } | undefined;

  return ok({
    batchId: String(batch.id),
    batchCode: String(batch.batch_code),
    status: String(batch.status ?? "unknown"),
    analysisEntityKey:
      (batch.analysis_entity_key as string | null) ?? null,
    machineId: (batch.machine_id as string | null) ?? null,
    machineName: (batch.machine_name as string | null) ?? null,
    plannedInputGrams:
      batch.planned_input_grams == null
        ? null
        : Number(batch.planned_input_grams),
    actualInputGrams:
      batch.actual_input_grams == null
        ? null
        : Number(batch.actual_input_grams),
    greenLotIds: greenLots,
    hasCurve: curve != null,
    qualityLabel,
    qualityNotes,
    phaseMetrics,
    eventTypes,
    confirmedFcs,
    hasGasOrAirflowEvents,
    cuppingSessionCount: cuppingRows.length,
    cuppingScorerCount: scorers.size,
    meanCuppingTotal:
      scores.length === 0
        ? null
        : scores.reduce((a, b) => a + b, 0) / scores.length,
    isDemo: Boolean(demoCurve || demoCupping),
  });
}

/** 正式历史候选：仅已完成/待复核；演示与未完成在资格层再排除 */
function listPeerBatchIds(
  db: DatabaseSync,
  ownerId: string,
  machineId: string | null,
  subjectId: string,
): string[] {
  if (!machineId) {
    return (
      db
        .prepare(
          `SELECT id FROM roast_batches
           WHERE owner_id = ? AND id != ?
             AND status IN ('completed', 'awaiting_review')
           ORDER BY created_at DESC
           LIMIT 40`,
        )
        .all(ownerId, subjectId) as Array<{ id: string }>
    ).map((r) => r.id);
  }
  return (
    db
      .prepare(
        `SELECT id FROM roast_batches
         WHERE owner_id = ? AND machine_id = ? AND id != ?
           AND status IN ('completed', 'awaiting_review')
         ORDER BY created_at DESC
         LIMIT 40`,
      )
      .all(ownerId, machineId, subjectId) as Array<{ id: string }>
  ).map((r) => r.id);
}

function toEligibilityInput(fp: BatchFingerprint) {
  return {
    batchId: fp.batchId,
    status: fp.status,
    isDemo: fp.isDemo,
    hasCurve: fp.hasCurve,
    qualityLabel: fp.qualityLabel,
    machineId: fp.machineId,
    hasChargeAndDrop:
      fp.eventTypes.includes("charge") && fp.eventTypes.includes("drop"),
    cuppingSessionCount: fp.cuppingSessionCount,
  };
}

function selectFormalTechnicalPeers(
  subject: BatchFingerprint,
  peers: BatchFingerprint[],
): BatchFingerprint[] {
  const eligible = peers.filter((p) => {
    const e = evaluateSampleEligibility(
      toEligibilityInput(p),
      "technical_comparison",
    );
    return e.eligible;
  });
  return dedupeSampleEntities(
    subject.batchId,
    eligible.map((p) => ({
      ...p,
      entityKey: sampleEntityKey({
        entityKey: p.analysisEntityKey,
        batchId: p.batchId,
        machineId: p.machineId,
        batchCode: p.batchCode,
      }),
    })),
  );
}

export function findSimilarBatches(
  db: DbHandle,
  roastBatchId: string,
  ownerId = LOCAL_OWNER_ID,
  gate: SuggestionSampleGate = DEFAULT_SUGGESTION_SAMPLE_GATE,
): Result<{ subject: BatchFingerprint; similar: SimilarBatchMatch[] }> {
  const subjectRes = loadFingerprint(db, roastBatchId, ownerId);
  if (!subjectRes.ok) return subjectRes;
  const subject = omitMachineName(subjectRes.value);
  const peers = loadPeers(db, ownerId, subject);
  return ok({
    subject,
    similar: rankSimilarBatches(subject, peers, { gate }),
  });
}

export function diagnoseBatchDataQuality(
  db: DbHandle,
  roastBatchId: string,
  ownerId = LOCAL_OWNER_ID,
): Result<DataQualityDiagnosis & { subject: BatchFingerprint }> {
  const subjectRes = loadFingerprint(db, roastBatchId, ownerId);
  if (!subjectRes.ok) return subjectRes;
  const subject = omitMachineName(subjectRes.value);
  return ok({ ...diagnoseSuggestionDataQuality(subject), subject });
}

function omitMachineName(
  value: BatchFingerprint & { machineName: string | null },
): BatchFingerprint {
  return {
    batchId: value.batchId,
    batchCode: value.batchCode,
    status: value.status,
    analysisEntityKey: value.analysisEntityKey,
    machineId: value.machineId,
    plannedInputGrams: value.plannedInputGrams,
    actualInputGrams: value.actualInputGrams,
    greenLotIds: value.greenLotIds,
    hasCurve: value.hasCurve,
    qualityLabel: value.qualityLabel,
    qualityNotes: value.qualityNotes,
    phaseMetrics: value.phaseMetrics,
    eventTypes: value.eventTypes,
    confirmedFcs: value.confirmedFcs,
    hasGasOrAirflowEvents: value.hasGasOrAirflowEvents,
    cuppingSessionCount: value.cuppingSessionCount,
    cuppingScorerCount: value.cuppingScorerCount,
    meanCuppingTotal: value.meanCuppingTotal,
    isDemo: value.isDemo,
  };
}

function loadPeers(
  db: DbHandle,
  ownerId: string,
  subject: BatchFingerprint,
): BatchFingerprint[] {
  const peerIds = listPeerBatchIds(
    db,
    ownerId,
    subject.machineId,
    subject.batchId,
  );
  const peers: BatchFingerprint[] = [];
  for (const id of peerIds) {
    const peer = loadFingerprint(db, id, ownerId);
    if (peer.ok) peers.push(omitMachineName(peer.value));
  }
  return selectFormalTechnicalPeers(subject, peers);
}

export function generateBatchSuggestions(
  db: DbHandle,
  roastBatchId: string,
  ownerId = LOCAL_OWNER_ID,
  options?: { persist?: boolean; gate?: SuggestionSampleGate },
): Result<SuggestionReport> {
  const gate = options?.gate ?? DEFAULT_SUGGESTION_SAMPLE_GATE;
  const subjectRes = loadFingerprint(db, roastBatchId, ownerId);
  if (!subjectRes.ok) return subjectRes;
  const machineName = subjectRes.value.machineName;
  const subject = omitMachineName(subjectRes.value);

  const peers = loadPeers(db, ownerId, subject);
  const similar = rankSimilarBatches(subject, peers, { gate });
  const recommendations = buildRecommendations({ subject, similar, gate });
  const sampleGate = evaluateSampleGate(subject, similar, gate);
  const openness = summarizeSuggestionOpenness(
    recommendations.map((r) => r.level),
  );
  const dataQuality = diagnoseSuggestionDataQuality(subject);

  const subjectEligibility = evaluateSampleEligibility(
    toEligibilityInput(subject),
    "technical_comparison",
  );
  const sensoryPeers = peers.filter(
    (p) =>
      evaluateSampleEligibility(toEligibilityInput(p), "sensory_association")
        .eligible,
  );
  const evidenceLevel = assignEvidenceLevel({
    formalTechnicalPeerCount: similar.length,
    sensoryPeerCount: sensoryPeers.length,
    hasBlockingDataQuality: dataQuality.blocking,
    unverifiedL3GatePasses: sampleGate.passesL3,
  });

  const curve = getLatestCurveRun(db, roastBatchId, ownerId);
  const analysisSnapshot = buildAnalysisInputSnapshot({
    roastBatchId: subject.batchId,
    purpose: "technical_comparison",
    curve: {
      roastBatchId: subject.batchId,
      curveRunId: curve?.id ?? null,
      sourceFileName: null,
      sourceFileSha256: null,
      sampleCount: curve?.samples.length ?? 0,
      qualityLabel: subject.qualityLabel,
      algorithmVersions: {
        phaseMetrics: subject.phaseMetrics?.algorithmVersion,
      },
    },
    events: subject.eventTypes.map((type) => ({
      type,
      tSeconds: 0,
      temperatureC: null,
      source: "imported" as const,
    })),
    historyCandidates: similar.map((m) => {
      const peer = peers.find((p) => p.batchId === m.batchId);
      const elig = evaluateSampleEligibility(
        toEligibilityInput(
          peer ?? {
            ...subject,
            batchId: m.batchId,
            batchCode: m.batchCode,
            isDemo: m.isDemo,
          },
        ),
        "technical_comparison",
      );
      return {
        batchId: m.batchId,
        entityKey: sampleEntityKey({
          entityKey: peer?.analysisEntityKey,
          batchId: m.batchId,
          machineId: m.machineId,
          batchCode: m.batchCode,
        }),
        eligibility: elig,
      };
    }),
    subjectEligibility,
    ruleVersions: {
      suggestion: SUGGESTION_RULE_VERSION,
      sampleEligibility: SAMPLE_ELIGIBILITY_RULE_VERSION,
    },
  });

  const report: SuggestionReport = {
    roastBatchId: subject.batchId,
    batchCode: subject.batchCode,
    machineId: subject.machineId,
    machineName,
    ruleVersion: SUGGESTION_RULE_VERSION,
    disclaimer: SUGGESTION_DISCLAIMER,
    generatedAt: new Date().toISOString(),
    subject,
    dataQuality,
    similarBatches: similar,
    recommendations,
    sampleGate,
    openness,
    evidenceLevel,
    analysisSnapshot,
    autoApplyForbidden: true,
    isDemoContext: subject.isDemo || similar.some((s) => s.isDemo),
    aiExplain: {
      autonomousResearchEnabled: false,
      requiresConfiguration: true,
    },
  };

  if (options?.persist) {
    persistSuggestionRun(db, report, ownerId);
  }

  return ok(report);
}

export function persistSuggestionRun(
  db: DbHandle,
  report: SuggestionReport,
  ownerId = LOCAL_OWNER_ID,
): SuggestionRunRecord {
  return withTransaction(db, () => {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    db.prepare(
      `INSERT INTO suggestion_runs
       (id, owner_id, roast_batch_id, rule_version, report_json, is_demo, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      ownerId,
      report.roastBatchId,
      report.ruleVersion,
      JSON.stringify(report),
      report.isDemoContext ? 1 : 0,
      createdAt,
    );
    persistAnalysisSnapshot(
      db,
      {
        roastBatchId: report.roastBatchId,
        suggestionRunId: id,
        snapshot: report.analysisSnapshot,
      },
      ownerId,
    );
    return {
      id,
      ownerId,
      roastBatchId: report.roastBatchId,
      ruleVersion: report.ruleVersion,
      isDemo: report.isDemoContext,
      createdAt,
      report,
    };
  });
}

export function listSuggestionRuns(
  db: DbHandle,
  roastBatchId: string,
  ownerId = LOCAL_OWNER_ID,
): Array<Omit<SuggestionRunRecord, "report"> & { reportPreview: string }> {
  const rows = db
    .prepare(
      `SELECT id, owner_id, roast_batch_id, rule_version, is_demo, created_at, report_json
       FROM suggestion_runs
       WHERE owner_id = ? AND roast_batch_id = ?
       ORDER BY created_at DESC
       LIMIT 20`,
    )
    .all(ownerId, roastBatchId) as Record<string, unknown>[];

  return rows.map((row) => ({
    id: String(row.id),
    ownerId: String(row.owner_id),
    roastBatchId: String(row.roast_batch_id),
    ruleVersion: String(row.rule_version),
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at),
    reportPreview: SUGGESTION_DISCLAIMER,
  }));
}

export function listBatchesForSuggestion(
  db: DbHandle,
  ownerId = LOCAL_OWNER_ID,
): Array<{
  id: string;
  batchCode: string;
  status: string;
  machineName: string | null;
  hasCurve: boolean;
}> {
  const rows = db
    .prepare(
      `SELECT b.id, b.batch_code, b.status, m.name AS machine_name,
              EXISTS(
                SELECT 1 FROM curve_analysis_runs c WHERE c.roast_batch_id = b.id
              ) AS has_curve
       FROM roast_batches b
       LEFT JOIN roaster_machines m ON m.id = b.machine_id
       WHERE b.owner_id = ?
       ORDER BY b.created_at DESC
       LIMIT 50`,
    )
    .all(ownerId) as Record<string, unknown>[];

  return rows.map((r) => ({
    id: String(r.id),
    batchCode: String(r.batch_code),
    status: String(r.status),
    machineName: (r.machine_name as string | null) ?? null,
    hasCurve: Boolean(r.has_curve),
  }));
}

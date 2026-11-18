import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import {
  looksLikeArtisanCsv,
  parseArtisanCsv,
} from "@/domain/artisan-csv-parser";
import {
  parseCropsterXls,
  CROPSTER_XLS_PARSER_NAME,
} from "@/domain/cropster-xls-parser";
import {
  validateCurveSamples,
  type CurveValidationReport,
} from "@/domain/curve-validation";
import { detectCandidateEvents, type CandidateRoastEvent } from "@/domain/event-detection";
import {
  getBatchAnalysisEntityKey,
  invalidateSnapshotsForBatch,
  setBatchAnalysisEntityKey,
} from "@/services/analysis-snapshot-store";
import {
  parseGenericCsv,
  previewCsvHeaders,
  type ColumnMapping,
} from "@/domain/generic-csv-parser";
import { HB_TC4_PROTOCOL_VERSION } from "@/domain/hb-tc4";
import { err, ok, type Result } from "@/domain/result";
import { calculatePhaseMetrics } from "@/domain/roast-metrics";
import { calculateRoR, DEFAULT_ROR_CONFIG } from "@/domain/ror";
import type {
  PhaseMetrics,
  RoRConfig,
  RoRPoint,
  RoastEvent,
  RoastSample,
} from "@/domain/types";
import { withTransaction } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";

export type RoastFileRecord = {
  id: string;
  ownerId: string;
  roastBatchId: string;
  originalFilename: string;
  contentType: string | null;
  encoding: string | null;
  byteSize: number;
  sha256: string;
  isDemo: boolean;
  createdAt: string;
};

export type CurveAnalysisRun = {
  id: string;
  ownerId: string;
  roastBatchId: string;
  roastFileId: string;
  parserName: string;
  parserVersion: string;
  columnMapping: ColumnMapping | null;
  samples: RoastSample[];
  qualityReport: CurveValidationReport;
  rorConfig: RoRConfig;
  rorPoints: RoRPoint[];
  phaseMetrics: PhaseMetrics | null;
  importedEvents: RoastEvent[];
  candidateEvents: CandidateRoastEvent[];
  status: string;
  createdAt: string;
  updatedAt: string;
};

function nowIso() {
  return new Date().toISOString();
}

function sha256Text(text: string) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function mapFile(row: Record<string, unknown>): RoastFileRecord {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    roastBatchId: String(row.roast_batch_id),
    originalFilename: String(row.original_filename),
    contentType: (row.content_type as string | null) ?? null,
    encoding: (row.encoding as string | null) ?? null,
    byteSize: Number(row.byte_size),
    sha256: String(row.sha256),
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at),
  };
}

function mapRun(row: Record<string, unknown>): CurveAnalysisRun {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    roastBatchId: String(row.roast_batch_id),
    roastFileId: String(row.roast_file_id),
    parserName: String(row.parser_name),
    parserVersion: String(row.parser_version),
    columnMapping: row.column_mapping_json
      ? (JSON.parse(String(row.column_mapping_json)) as ColumnMapping)
      : null,
    samples: JSON.parse(String(row.samples_json)) as RoastSample[],
    qualityReport: JSON.parse(
      String(row.quality_report_json),
    ) as CurveValidationReport,
    rorConfig: JSON.parse(String(row.ror_config_json)) as RoRConfig,
    rorPoints: JSON.parse(String(row.ror_points_json)) as RoRPoint[],
    phaseMetrics: row.phase_metrics_json
      ? (JSON.parse(String(row.phase_metrics_json)) as PhaseMetrics)
      : null,
    importedEvents: row.imported_events_json
      ? (JSON.parse(String(row.imported_events_json)) as RoastEvent[])
      : [],
    candidateEvents: row.candidate_events_json
      ? (JSON.parse(String(row.candidate_events_json)) as CandidateRoastEvent[])
      : [],
    status: String(row.status),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function assertBatch(
  db: DatabaseSync,
  batchId: string,
  ownerId: string,
): Result<void> {
  const row = db
    .prepare(`SELECT id FROM roast_batches WHERE id = ? AND owner_id = ?`)
    .get(batchId, ownerId);
  if (!row) return err("NOT_FOUND", "找不到烘焙批次");
  return ok(undefined);
}

function buildAnalysisFromSamples(input: {
  samples: RoastSample[];
  importedEvents: RoastEvent[];
  totalSourceRows: number;
  excludedRowCount: number;
  exclusionReasons: Record<string, number>;
  rorConfig?: RoRConfig;
}): Result<{
  qualityReport: CurveValidationReport;
  rorConfig: RoRConfig;
  rorPoints: RoRPoint[];
  phaseMetrics: PhaseMetrics | null;
  candidateEvents: CandidateRoastEvent[];
  warnings: string[];
}> {
  const quality = validateCurveSamples(input.samples, undefined, {
    totalSourceRows: input.totalSourceRows,
    excludedRowCount: input.excludedRowCount,
    exclusionReasons: input.exclusionReasons,
  });
  if (!quality.ok) return quality;

  const rorConfig = input.rorConfig ?? { ...DEFAULT_ROR_CONFIG };
  const ror = calculateRoR(input.samples, rorConfig);
  if (!ror.ok) return ror;

  const warnings = [...quality.warnings, ...ror.warnings];
  let phaseMetrics: PhaseMetrics | null = null;
  if (input.importedEvents.length) {
    const phases = calculatePhaseMetrics(input.importedEvents);
    if (phases.ok) phaseMetrics = phases.value;
    else warnings.push(phases.error.message);
  }

  const charge = input.importedEvents.find((e) => e.type === "charge");
  const candidates = detectCandidateEvents(input.samples, {
    chargeTSeconds: charge?.tSeconds ?? null,
  });
  const candidateEvents = candidates.ok ? candidates.value : [];
  if (candidates.ok) warnings.push(...candidates.warnings);

  return ok({
    qualityReport: quality.value,
    rorConfig,
    rorPoints: ror.value,
    phaseMetrics,
    candidateEvents,
    warnings,
  });
}

export function previewCurveUpload(
  text: string,
): Result<{
  kind: "artisan" | "generic";
  headers: string[];
  previewRows: string[][];
  artisanDetected: boolean;
}> {
  if (looksLikeArtisanCsv(text)) {
    const parsed = parseArtisanCsv(text);
    if (parsed.ok) {
      return ok({
        kind: "artisan",
        headers: ["Time2", "BT", "ET", "Event"],
        previewRows: parsed.value.samples.slice(0, 5).map((s) => [
          String(s.tSeconds),
          s.btC === null ? "" : String(s.btC),
          s.etC === null ? "" : String(s.etC),
          "",
        ]),
        artisanDetected: true,
      });
    }
  }
  const preview = previewCsvHeaders(text);
  if (!preview.ok) return preview;
  return ok({
    kind: "generic",
    headers: preview.value.headers,
    previewRows: preview.value.previewRows,
    artisanDetected: false,
  });
}

export function importCurveFile(
  db: DatabaseSync,
  input: {
    roastBatchId: string;
    filename: string;
    text: string;
    contentType?: string | null;
    isDemo?: boolean;
    mapping?: ColumnMapping | null;
    rorConfig?: RoRConfig;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<{ file: RoastFileRecord; run: CurveAnalysisRun }> {
  return withTransaction(db, () => {
    const batchOk = assertBatch(db, input.roastBatchId, ownerId);
    if (!batchOk.ok) return batchOk;

    let parserName: string;
    let parserVersion: string;
    let samples: RoastSample[];
    let importedEvents: RoastEvent[] = [];
    let totalSourceRows: number;
    let excludedRowCount: number;
    let exclusionReasons: Record<string, number>;
    let columnMapping: ColumnMapping | null = input.mapping ?? null;

    if (looksLikeArtisanCsv(input.text) && !input.mapping) {
      const parsed = parseArtisanCsv(input.text);
      if (!parsed.ok) return parsed;
      parserName = parsed.value.parserName;
      parserVersion = parsed.value.parserVersion;
      samples = parsed.value.samples;
      importedEvents = parsed.value.importedEvents;
      totalSourceRows = parsed.value.totalSourceRows;
      excludedRowCount = parsed.value.excludedRowCount;
      exclusionReasons = parsed.value.exclusionReasons;
    } else {
      if (!input.mapping) {
        return err(
          "INVALID_INPUT",
          "非 Artisan 格式时须提供列映射（time/bt/et/temperatureUnit）",
        );
      }
      const parsed = parseGenericCsv(input.text, input.mapping);
      if (!parsed.ok) return parsed;
      parserName = parsed.value.parserName;
      parserVersion = parsed.value.parserVersion;
      samples = parsed.value.samples;
      totalSourceRows = parsed.value.totalSourceRows;
      excludedRowCount = parsed.value.excludedRowCount;
      exclusionReasons = parsed.value.exclusionReasons;
      columnMapping = input.mapping;
    }

    const built = buildAnalysisFromSamples({
      samples,
      importedEvents,
      totalSourceRows,
      excludedRowCount,
      exclusionReasons,
      rorConfig: input.rorConfig,
    });
    if (!built.ok) return built;

    const fileId = crypto.randomUUID();
    const runId = crypto.randomUUID();
    const now = nowIso();
    const hash = sha256Text(input.text);

    db.prepare(
      `INSERT INTO roast_files
       (id, owner_id, roast_batch_id, original_filename, content_type, encoding,
        byte_size, sha256, raw_text, is_demo, created_at)
       VALUES (?, ?, ?, ?, ?, 'utf-8', ?, ?, ?, ?, ?)`,
    ).run(
      fileId,
      ownerId,
      input.roastBatchId,
      input.filename,
      input.contentType ?? "text/csv",
      Buffer.byteLength(input.text, "utf8"),
      hash,
      input.text,
      input.isDemo ? 1 : 0,
      now,
    );

    db.prepare(
      `INSERT INTO curve_analysis_runs
       (id, owner_id, roast_batch_id, roast_file_id, parser_name, parser_version,
        column_mapping_json, samples_json, quality_report_json, ror_config_json,
        ror_points_json, phase_metrics_json, imported_events_json, candidate_events_json,
        status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?, ?)`,
    ).run(
      runId,
      ownerId,
      input.roastBatchId,
      fileId,
      parserName,
      parserVersion,
      columnMapping ? JSON.stringify(columnMapping) : null,
      JSON.stringify(samples),
      JSON.stringify(built.value.qualityReport),
      JSON.stringify(built.value.rorConfig),
      JSON.stringify(built.value.rorPoints),
      built.value.phaseMetrics
        ? JSON.stringify(built.value.phaseMetrics)
        : null,
      JSON.stringify(importedEvents),
      JSON.stringify(built.value.candidateEvents),
      now,
      now,
    );

    // 同炉重导：以曲线文件 sha 作为实体键；已有键则保留，保证跨导入稳定
    if (!getBatchAnalysisEntityKey(db, input.roastBatchId)) {
      setBatchAnalysisEntityKey(db, input.roastBatchId, `file:${hash}`);
    }
    invalidateSnapshotsForBatch(
      db,
      input.roastBatchId,
      ["curve_changed", "parse_changed"],
      ownerId,
    );

    const file = mapFile(
      db.prepare(`SELECT * FROM roast_files WHERE id = ?`).get(fileId) as Record<
        string,
        unknown
      >,
    );
    const run = mapRun(
      db
        .prepare(`SELECT * FROM curve_analysis_runs WHERE id = ?`)
        .get(runId) as Record<string, unknown>,
    );

    return ok({ file, run }, built.value.warnings);
  });
}

export function listCurveRunsForBatch(
  db: DatabaseSync,
  roastBatchId: string,
  ownerId = LOCAL_OWNER_ID,
): CurveAnalysisRun[] {
  return (
    db
      .prepare(
        `SELECT * FROM curve_analysis_runs
         WHERE owner_id = ? AND roast_batch_id = ?
         ORDER BY created_at DESC`,
      )
      .all(ownerId, roastBatchId) as Record<string, unknown>[]
  ).map(mapRun);
}

export function getLatestCurveRun(
  db: DatabaseSync,
  roastBatchId: string,
  ownerId = LOCAL_OWNER_ID,
): CurveAnalysisRun | null {
  const row = db
    .prepare(
      `SELECT * FROM curve_analysis_runs
       WHERE owner_id = ? AND roast_batch_id = ?
       ORDER BY created_at DESC LIMIT 1`,
    )
    .get(ownerId, roastBatchId) as Record<string, unknown> | undefined;
  return row ? mapRun(row) : null;
}

export function getCurveRun(
  db: DatabaseSync,
  runId: string,
  ownerId = LOCAL_OWNER_ID,
): Result<CurveAnalysisRun> {
  const row = db
    .prepare(
      `SELECT * FROM curve_analysis_runs WHERE id = ? AND owner_id = ?`,
    )
    .get(runId, ownerId) as Record<string, unknown> | undefined;
  if (!row) return err("NOT_FOUND", "找不到曲线分析记录");
  return ok(mapRun(row));
}

export function getRoastFile(
  db: DatabaseSync,
  fileId: string,
  ownerId = LOCAL_OWNER_ID,
): Result<RoastFileRecord & { rawText: string }> {
  const row = db
    .prepare(`SELECT * FROM roast_files WHERE id = ? AND owner_id = ?`)
    .get(fileId, ownerId) as Record<string, unknown> | undefined;
  if (!row) return err("NOT_FOUND", "找不到原始曲线文件");
  return ok({
    ...mapFile(row),
    rawText: String(row.raw_text),
  });
}

function persistAnalysisRun(
  db: DatabaseSync,
  input: {
    ownerId: string;
    roastBatchId: string;
    filename: string;
    contentType: string;
    rawText: string;
    isDemo: boolean;
    parserName: string;
    parserVersion: string;
    samples: RoastSample[];
    importedEvents: RoastEvent[];
    totalSourceRows: number;
    excludedRowCount: number;
    exclusionReasons: Record<string, number>;
    columnMapping?: ColumnMapping | null;
    rorConfig?: RoRConfig;
    status?: string;
  },
): Result<{ file: RoastFileRecord; run: CurveAnalysisRun }> {
  const built = buildAnalysisFromSamples({
    samples: input.samples,
    importedEvents: input.importedEvents,
    totalSourceRows: input.totalSourceRows,
    excludedRowCount: input.excludedRowCount,
    exclusionReasons: input.exclusionReasons,
    rorConfig: input.rorConfig,
  });
  if (!built.ok) return built;

  const fileId = crypto.randomUUID();
  const runId = crypto.randomUUID();
  const now = nowIso();
  const hash = sha256Text(input.rawText);

  db.prepare(
    `INSERT INTO roast_files
     (id, owner_id, roast_batch_id, original_filename, content_type, encoding,
      byte_size, sha256, raw_text, is_demo, created_at)
     VALUES (?, ?, ?, ?, ?, 'utf-8', ?, ?, ?, ?, ?)`,
  ).run(
    fileId,
    input.ownerId,
    input.roastBatchId,
    input.filename,
    input.contentType,
    Buffer.byteLength(input.rawText, "utf8"),
    hash,
    input.rawText,
    input.isDemo ? 1 : 0,
    now,
  );

  db.prepare(
    `INSERT INTO curve_analysis_runs
     (id, owner_id, roast_batch_id, roast_file_id, parser_name, parser_version,
      column_mapping_json, samples_json, quality_report_json, ror_config_json,
      ror_points_json, phase_metrics_json, imported_events_json, candidate_events_json,
      status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    runId,
    input.ownerId,
    input.roastBatchId,
    fileId,
    input.parserName,
    input.parserVersion,
    input.columnMapping ? JSON.stringify(input.columnMapping) : null,
    JSON.stringify(input.samples),
    JSON.stringify(built.value.qualityReport),
    JSON.stringify(built.value.rorConfig),
    JSON.stringify(built.value.rorPoints),
    built.value.phaseMetrics ? JSON.stringify(built.value.phaseMetrics) : null,
    JSON.stringify(input.importedEvents),
    JSON.stringify(built.value.candidateEvents),
    input.status ?? "ready",
    now,
    now,
  );

  const file = mapFile(
    db.prepare(`SELECT * FROM roast_files WHERE id = ?`).get(fileId) as Record<
      string,
      unknown
    >,
  );
  const run = mapRun(
    db
      .prepare(`SELECT * FROM curve_analysis_runs WHERE id = ?`)
      .get(runId) as Record<string, unknown>,
  );
  return ok({ file, run }, built.value.warnings);
}

/** Cropster .xls/.xlsx（二进制）→ 与 Artisan 相同的曲线存储模型 */
export function importCropsterCurveFile(
  db: DatabaseSync,
  input: {
    roastBatchId: string;
    filename: string;
    bytes: Uint8Array;
    isDemo?: boolean;
    rorConfig?: RoRConfig;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<{ file: RoastFileRecord; run: CurveAnalysisRun }> {
  return withTransaction(db, () => {
    const batchOk = assertBatch(db, input.roastBatchId, ownerId);
    if (!batchOk.ok) return batchOk;

    const parsed = parseCropsterXls(input.bytes);
    if (!parsed.ok) return parsed;

    const rawMeta = JSON.stringify({
      source: CROPSTER_XLS_PARSER_NAME,
      sheetNames: parsed.value.sheetNames,
      notes: parsed.value.notes,
      isDemo: Boolean(input.isDemo),
    });

    return persistAnalysisRun(db, {
      ownerId,
      roastBatchId: input.roastBatchId,
      filename: input.filename,
      contentType: "application/vnd.ms-excel",
      rawText: rawMeta,
      isDemo: Boolean(input.isDemo),
      parserName: parsed.value.parserName,
      parserVersion: parsed.value.parserVersion,
      samples: parsed.value.samples,
      importedEvents: parsed.value.importedEvents,
      totalSourceRows: parsed.value.totalSourceRows,
      excludedRowCount: parsed.value.excludedRowCount,
      exclusionReasons: parsed.value.exclusionReasons,
      rorConfig: input.rorConfig,
    });
  });
}

/**
 * 机边直连/模拟器：开始记录（空曲线 run，随后追加采样）。
 * 只读采集，不发送控制指令。
 */
export function startLiveCurveRecording(
  db: DatabaseSync,
  input: {
    roastBatchId: string;
    source: "hb-tc4-live" | "hb-tc4-simulator";
    variant: string;
    isDemo?: boolean;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<{ file: RoastFileRecord; run: CurveAnalysisRun }> {
  return withTransaction(db, () => {
    const batchOk = assertBatch(db, input.roastBatchId, ownerId);
    if (!batchOk.ok) return batchOk;

    // 占位 ≥ minPoints；首批真实采样追加后合并（过滤近似室温占位可在 UI 侧忽略）
    const placeholder: RoastSample[] = Array.from({ length: 5 }, (_, i) => ({
      tSeconds: i,
      btC: 25 + i * 0.05,
      etC: 25 + i * 0.05,
      sourceRow: i,
      qualityFlags: [] as RoastSample["qualityFlags"],
    }));

    return persistAnalysisRun(db, {
      ownerId,
      roastBatchId: input.roastBatchId,
      filename: `${input.source}-${input.variant}-${Date.now()}.jsonl`,
      contentType: "application/x-hb-tc4-live",
      rawText: JSON.stringify({
        protocol: HB_TC4_PROTOCOL_VERSION,
        source: input.source,
        variant: input.variant,
        startedAt: nowIso(),
        lines: [] as string[],
      }),
      isDemo: Boolean(input.isDemo) || input.source === "hb-tc4-simulator",
      parserName: input.source,
      parserVersion: HB_TC4_PROTOCOL_VERSION,
      samples: placeholder,
      importedEvents: [],
      totalSourceRows: 0,
      excludedRowCount: 0,
      exclusionReasons: {},
      status: "recording",
    });
  });
}

export function appendLiveCurveSamples(
  db: DatabaseSync,
  input: {
    runId: string;
    samples: RoastSample[];
    events?: RoastEvent[];
    rawLines?: string[];
    finalize?: boolean;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<CurveAnalysisRun> {
  return withTransaction(db, () => {
    const existing = getCurveRun(db, input.runId, ownerId);
    if (!existing.ok) return existing;
    const run = existing.value;
    if (run.status !== "recording" && !input.finalize) {
      return err("CONFLICT", "当前曲线分析不在录制中，无法追加采样");
    }

    const existingLive = run.samples.filter((s) => s.btC != null || s.etC != null);
    const looksLikePlaceholder =
      existingLive.length > 0 &&
      existingLive.every(
        (s) =>
          (s.btC ?? 0) < 40 &&
          (s.etC ?? 0) < 40 &&
          s.tSeconds <= 10,
      );
    const mergedSamples = [
      ...(looksLikePlaceholder && input.samples.length > 0 ? [] : existingLive),
      ...input.samples,
    ].sort((a, b) => a.tSeconds - b.tSeconds);

    const eventMap = new Map<string, RoastEvent>();
    for (const e of [...run.importedEvents, ...(input.events ?? [])]) {
      eventMap.set(`${e.type}:${e.tSeconds}`, e);
    }
    const importedEvents = [...eventMap.values()].sort(
      (a, b) => a.tSeconds - b.tSeconds,
    );

    if (mergedSamples.length < 2 && input.finalize) {
      return err("INSUFFICIENT_DATA", "采样点不足，无法结束录制");
    }

    const samplesForBuild =
      mergedSamples.length >= 2
        ? mergedSamples
        : mergedSamples.length === 1
          ? [
              mergedSamples[0]!,
              {
                ...mergedSamples[0]!,
                tSeconds: mergedSamples[0]!.tSeconds + 1,
                sourceRow: (mergedSamples[0]!.sourceRow ?? 0) + 1,
              },
            ]
          : run.samples;

    const built = buildAnalysisFromSamples({
      samples: samplesForBuild,
      importedEvents,
      totalSourceRows: samplesForBuild.length,
      excludedRowCount: 0,
      exclusionReasons: {},
      rorConfig: run.rorConfig,
    });
    if (!built.ok) return built;

    const fileRow = db
      .prepare(`SELECT raw_text FROM roast_files WHERE id = ?`)
      .get(run.roastFileId) as { raw_text: string } | undefined;
    let rawObj: { lines?: string[]; [k: string]: unknown } = {};
    try {
      rawObj = JSON.parse(fileRow?.raw_text ?? "{}") as typeof rawObj;
    } catch {
      rawObj = {};
    }
    if (input.rawLines?.length) {
      rawObj.lines = [...(rawObj.lines ?? []), ...input.rawLines];
    }
    const now = nowIso();
    db.prepare(
      `UPDATE roast_files SET raw_text = ?, byte_size = ?, sha256 = ? WHERE id = ?`,
    ).run(
      JSON.stringify(rawObj),
      Buffer.byteLength(JSON.stringify(rawObj), "utf8"),
      sha256Text(JSON.stringify(rawObj)),
      run.roastFileId,
    );

    db.prepare(
      `UPDATE curve_analysis_runs
       SET samples_json = ?, quality_report_json = ?, ror_config_json = ?,
           ror_points_json = ?, phase_metrics_json = ?, imported_events_json = ?,
           candidate_events_json = ?, status = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      JSON.stringify(mergedSamples.length ? mergedSamples : samplesForBuild),
      JSON.stringify(built.value.qualityReport),
      JSON.stringify(built.value.rorConfig),
      JSON.stringify(built.value.rorPoints),
      built.value.phaseMetrics ? JSON.stringify(built.value.phaseMetrics) : null,
      JSON.stringify(importedEvents),
      JSON.stringify(built.value.candidateEvents),
      input.finalize ? "ready" : "recording",
      now,
      input.runId,
    );

    const next = getCurveRun(db, input.runId, ownerId);
    if (!next.ok) return next;
    return ok(next.value, built.value.warnings);
  });
}

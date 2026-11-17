import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isResultErr } from "@/domain/result";
import { LOCAL_OWNER_ID } from "@/lib/owner";

declare global {
  var __sanxiongdiDb: DatabaseSync | undefined;
}

function schemaSql(): string {
  return fs.readFileSync(
    path.join(process.cwd(), "src/db/sqlite-schema.sql"),
    "utf8",
  );
}

export function ensureDefaultLocation(db: DatabaseSync, ownerId: string) {
  const existing = db
    .prepare(
      `SELECT id FROM locations WHERE owner_id = ? AND is_default = 1 LIMIT 1`,
    )
    .get(ownerId) as { id: string } | undefined;
  if (existing) return;

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO locations (id, owner_id, code, name, is_default, created_at)
     VALUES (?, ?, ?, ?, 1, ?)`,
  ).run(crypto.randomUUID(), ownerId, "MAIN", "主仓", now);
}

function tableHasColumn(db: DatabaseSync, table: string, column: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{
    name: string;
  }>;
  return cols.some((c) => c.name === column);
}

/** 既有库补列：finished_lots.reserved_bags（Sprint 6） */
function ensureFinishedLotReservedColumn(db: DatabaseSync) {
  if (tableHasColumn(db, "finished_lots", "reserved_bags")) return;
  db.exec(
    `ALTER TABLE finished_lots ADD COLUMN reserved_bags INTEGER NOT NULL DEFAULT 0`,
  );
}

/** r8.2：成品质量分层袋数（P0-5） */
function ensureFinishedLotQualityLayers(db: DatabaseSync) {
  if (!tableHasColumn(db, "finished_lots", "pending_bags")) {
    db.exec(
      `ALTER TABLE finished_lots ADD COLUMN pending_bags INTEGER NOT NULL DEFAULT 0`,
    );
  }
  if (!tableHasColumn(db, "finished_lots", "released_bags")) {
    db.exec(
      `ALTER TABLE finished_lots ADD COLUMN released_bags INTEGER NOT NULL DEFAULT 0`,
    );
  }
  if (!tableHasColumn(db, "finished_lots", "rejected_bags")) {
    db.exec(
      `ALTER TABLE finished_lots ADD COLUMN rejected_bags INTEGER NOT NULL DEFAULT 0`,
    );
  }
  if (!tableHasColumn(db, "finished_lots", "quarantined_bags")) {
    db.exec(
      `ALTER TABLE finished_lots ADD COLUMN quarantined_bags INTEGER NOT NULL DEFAULT 0`,
    );
  }
  // 回填：旧数据按 quality_status 投影到分层（仅当全为 0）
  db.exec(`
    UPDATE finished_lots
    SET pending_bags = on_hand_bags,
        released_bags = 0,
        rejected_bags = 0,
        quarantined_bags = 0
    WHERE pending_bags = 0 AND released_bags = 0 AND rejected_bags = 0
      AND quarantined_bags = 0 AND on_hand_bags > 0
      AND quality_status IN ('pending', 'retest');
  `);
  db.exec(`
    UPDATE finished_lots
    SET released_bags = on_hand_bags,
        pending_bags = 0,
        rejected_bags = 0,
        quarantined_bags = 0
    WHERE pending_bags = 0 AND released_bags = 0 AND rejected_bags = 0
      AND quarantined_bags = 0 AND on_hand_bags > 0
      AND quality_status = 'released';
  `);
  db.exec(`
    UPDATE finished_lots
    SET rejected_bags = on_hand_bags,
        pending_bags = 0,
        released_bags = 0,
        quarantined_bags = 0
    WHERE pending_bags = 0 AND released_bags = 0 AND rejected_bags = 0
      AND quarantined_bags = 0 AND on_hand_bags > 0
      AND quality_status = 'rejected';
  `);
  db.exec(`
    UPDATE finished_lots
    SET quarantined_bags = on_hand_bags,
        pending_bags = 0,
        released_bags = 0,
        rejected_bags = 0
    WHERE pending_bags = 0 AND released_bags = 0 AND rejected_bags = 0
      AND quarantined_bags = 0 AND on_hand_bags > 0
      AND quality_status = 'quarantined';
  `);
}

/** r8.2：烘焙损耗字段（P1-4） */
function ensureRoastBatchLossColumns(db: DatabaseSync) {
  if (!tableHasColumn(db, "roast_batches", "loss_grams")) {
    db.exec(`ALTER TABLE roast_batches ADD COLUMN loss_grams INTEGER`);
  }
  if (!tableHasColumn(db, "roast_batches", "loss_reason")) {
    db.exec(`ALTER TABLE roast_batches ADD COLUMN loss_reason TEXT`);
  }
}

/** AI V1.2：同炉实体键（既有库补列；新库已在 schema） */
function ensureAiV12AnalysisColumns(db: DatabaseSync) {
  if (!tableHasColumn(db, "roast_batches", "analysis_entity_key")) {
    db.exec(`ALTER TABLE roast_batches ADD COLUMN analysis_entity_key TEXT`);
  }
}

/** AI V1.2：经验晋升证据快照与知识语义（既有库补列） */
function ensureExperienceEvidenceColumns(db: DatabaseSync) {
  if (!tableHasColumn(db, "experience_records", "knowledge_kind")) {
    db.exec(
      `ALTER TABLE experience_records ADD COLUMN knowledge_kind TEXT NOT NULL DEFAULT 'observational_archive'`,
    );
  }
  if (!tableHasColumn(db, "experience_records", "evidence_snapshot_json")) {
    db.exec(`ALTER TABLE experience_records ADD COLUMN evidence_snapshot_json TEXT`);
  }
  if (!tableHasColumn(db, "experience_records", "promotion_rule_version")) {
    db.exec(`ALTER TABLE experience_records ADD COLUMN promotion_rule_version TEXT`);
  }
}

export type DbHandle = DatabaseSync;

export type OpenDatabaseOptions = {
  ownerId?: string;
  /** 默认 true；云端 pull 前应关闭，避免与远端主仓 id 冲突 */
  seedDefaultLocation?: boolean;
};

/** 本地默认使用 SQLite；云端模式用内存库承接 pull/push 快照。 */
export function openDatabase(
  sqlitePath?: string,
  options: OpenDatabaseOptions = {},
): DatabaseSync {
  const filePath =
    sqlitePath ??
    process.env.SQLITE_PATH ??
    path.join(process.cwd(), ".data", "sprint1.sqlite");

  if (filePath !== ":memory:") {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }

  const db = new DatabaseSync(filePath);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec(schemaSql());
  ensureFinishedLotReservedColumn(db);
  ensureFinishedLotQualityLayers(db);
  ensureRoastBatchLossColumns(db);
  ensureAiV12AnalysisColumns(db);
  ensureExperienceEvidenceColumns(db);
  if (options.seedDefaultLocation !== false) {
    ensureDefaultLocation(db, options.ownerId ?? LOCAL_OWNER_ID);
  }
  return db;
}

export function getDb(): DatabaseSync {
  if (!globalThis.__sanxiongdiDb) {
    globalThis.__sanxiongdiDb = openDatabase();
  }
  return globalThis.__sanxiongdiDb;
}

/** 测试用内存库（默认写入主仓）。云端 pull 请用 `openCloudScratchDatabase`。 */
export function openMemoryDatabase(ownerId = LOCAL_OWNER_ID): DatabaseSync {
  return openDatabase(":memory:", {
    ownerId,
    seedDefaultLocation: true,
  });
}

/** 云端快照暂存：不预置主仓，避免与远端 MAIN 行冲突；pull 后再 ensure。 */
export function openCloudScratchDatabase(ownerId: string): DatabaseSync {
  return openDatabase(":memory:", {
    ownerId,
    seedDefaultLocation: false,
  });
}

/**
 * 开启 IMMEDIATE 事务。
 * - 回调抛错 → ROLLBACK 再抛出
 * - 回调返回 Result.err（`{ ok: false }`）→ ROLLBACK 并原样返回（P0-1）
 * - 其余返回值 → COMMIT
 */
export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const value = fn();
    if (isResultErr(value)) {
      db.exec("ROLLBACK");
      return value;
    }
    db.exec("COMMIT");
    return value;
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // ignore rollback errors
    }
    throw error;
  }
}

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

/** 既有库补列：finished_lots.reserved_bags（Sprint 6） */
function ensureFinishedLotReservedColumn(db: DatabaseSync) {
  const cols = db.prepare(`PRAGMA table_info(finished_lots)`).all() as Array<{
    name: string;
  }>;
  if (cols.some((c) => c.name === "reserved_bags")) return;
  db.exec(
    `ALTER TABLE finished_lots ADD COLUMN reserved_bags INTEGER NOT NULL DEFAULT 0`,
  );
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

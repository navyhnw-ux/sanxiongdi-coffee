import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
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

function ensureDefaultLocation(db: DatabaseSync, ownerId: string) {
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

export type DbHandle = DatabaseSync;

/** 本地默认使用 SQLite；接入 Supabase 后由此工厂切换到 Postgres 客户端。 */
export function openDatabase(sqlitePath?: string): DatabaseSync {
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
  ensureDefaultLocation(db, LOCAL_OWNER_ID);
  return db;
}

export function getDb(): DatabaseSync {
  if (!globalThis.__sanxiongdiDb) {
    globalThis.__sanxiongdiDb = openDatabase();
  }
  return globalThis.__sanxiongdiDb;
}

/** 测试用：每次新开内存库，避免串库。 */
export function openMemoryDatabase(): DatabaseSync {
  return openDatabase(":memory:");
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const value = fn();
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

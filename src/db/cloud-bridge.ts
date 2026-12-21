/**
 * 云端快照桥：用用户 JWT 的 Supabase 客户端拉取/写回业务表，
 * 业务逻辑仍跑在内存 SQLite 上（复用既有服务），从而跨设备同步。
 * 禁止 service_role；依赖 RLS（studio_id + 成员角色）。
 */
import type { DatabaseSync } from "node:sqlite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { StudioMembershipError } from "@/lib/studio-membership";
import { ensureDefaultLocation } from "@/db/client";
import {
  pickExistingColumns,
  stampStudioIdOnRows,
} from "@/lib/studio-access";

type OwnerTable = {
  name: string;
  /** profiles 用 id = auth.uid()；业务表兼容 owner_id 审计字段 */
  ownerCol: "owner_id" | "id";
  booleanCols?: string[];
  /** 只追加：push 时仅 insert，冲突忽略 */
  appendOnly?: boolean;
  /** 按 studio_id 拉写（profiles 除外） */
  studioScoped?: boolean;
};

type ChildTable = {
  name: string;
  parentTable: string;
  fk: string;
  booleanCols?: string[];
  appendOnly?: boolean;
};

const OWNER_TABLES: OwnerTable[] = [
  { name: "profiles", ownerCol: "id", studioScoped: false },
  {
    name: "suppliers",
    ownerCol: "owner_id",
    studioScoped: true,
  },
  {
    name: "locations",
    ownerCol: "owner_id",
    booleanCols: ["is_default"],
    studioScoped: true,
  },
  { name: "green_bean_profiles", ownerCol: "owner_id", studioScoped: true },
  { name: "green_bean_lots", ownerCol: "owner_id", studioScoped: true },
  { name: "inventory_documents", ownerCol: "owner_id", studioScoped: true },
  { name: "inventory_balances", ownerCol: "owner_id", studioScoped: true },
  {
    name: "inventory_movements",
    ownerCol: "owner_id",
    appendOnly: true,
    studioScoped: true,
  },
  { name: "audit_logs", ownerCol: "owner_id", appendOnly: true, studioScoped: true },
  { name: "roaster_machines", ownerCol: "owner_id", studioScoped: true },
  { name: "roast_batches", ownerCol: "owner_id", studioScoped: true },
  { name: "roasted_lots", ownerCol: "owner_id", studioScoped: true },
  {
    name: "roast_files",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
    studioScoped: true,
  },
  { name: "curve_analysis_runs", ownerCol: "owner_id", studioScoped: true },
  {
    name: "cupping_templates",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
    studioScoped: true,
  },
  {
    name: "cupping_sessions",
    ownerCol: "owner_id",
    booleanCols: ["quality_applied", "is_demo"],
    studioScoped: true,
  },
  {
    name: "roast_experiments",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
    studioScoped: true,
  },
  {
    name: "products",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
    studioScoped: true,
  },
  { name: "skus", ownerCol: "owner_id", studioScoped: true },
  {
    name: "recipes",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
    studioScoped: true,
  },
  { name: "packaging_boms", ownerCol: "owner_id", studioScoped: true },
  {
    name: "packaging_materials",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
    studioScoped: true,
  },
  {
    name: "finished_lots",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
    studioScoped: true,
  },
  {
    name: "production_runs",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
    studioScoped: true,
  },
  { name: "cost_entries", ownerCol: "owner_id", studioScoped: true },
  {
    name: "customers",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
    studioScoped: true,
  },
  {
    name: "orders",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
    studioScoped: true,
  },
  { name: "finished_lot_reservations", ownerCol: "owner_id", studioScoped: true },
  {
    name: "shipments",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
    studioScoped: true,
  },
  {
    name: "sales_returns",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
    studioScoped: true,
  },
  {
    name: "stocktakes",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
    studioScoped: true,
  },
  {
    name: "finished_lot_movements",
    ownerCol: "owner_id",
    appendOnly: true,
    studioScoped: true,
  },
  {
    name: "suggestion_runs",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
    studioScoped: true,
  },
];

const CHILD_TABLES: ChildTable[] = [
  { name: "inventory_document_lines", parentTable: "inventory_documents", fk: "document_id" },
  { name: "roast_batch_inputs", parentTable: "roast_batches", fk: "roast_batch_id" },
  { name: "roast_batch_events", parentTable: "roast_batches", fk: "roast_batch_id" },
  {
    name: "cupping_template_versions",
    parentTable: "cupping_templates",
    fk: "template_id",
    booleanCols: ["is_active"],
  },
  { name: "cupping_scores", parentTable: "cupping_sessions", fk: "session_id" },
  { name: "cupping_observations", parentTable: "cupping_sessions", fk: "session_id" },
  {
    name: "experiment_variables",
    parentTable: "roast_experiments",
    fk: "experiment_id",
    booleanCols: ["is_primary"],
  },
  { name: "experiment_results", parentTable: "roast_experiments", fk: "experiment_id" },
  { name: "recipe_versions", parentTable: "recipes", fk: "recipe_id" },
  { name: "recipe_ingredients", parentTable: "recipe_versions", fk: "recipe_version_id" },
  { name: "packaging_bom_lines", parentTable: "packaging_boms", fk: "packaging_bom_id" },
  { name: "production_inputs", parentTable: "production_runs", fk: "production_run_id" },
  { name: "production_outputs", parentTable: "production_runs", fk: "production_run_id" },
  { name: "order_items", parentTable: "orders", fk: "order_id" },
  { name: "shipment_lines", parentTable: "shipments", fk: "shipment_id" },
  { name: "sales_return_lines", parentTable: "sales_returns", fk: "return_id" },
  { name: "stocktake_lines", parentTable: "stocktakes", fk: "stocktake_id" },
];

/** 业务表云端拉取过滤列：工作室边界用 studio_id，不再用 owner_id=auth.uid()。 */
export function studioPullFilterColumn(table: {
  name: string;
  studioScoped?: boolean;
}): "studio_id" | "id" | "owner_id" {
  if (table.name === "profiles" || table.studioScoped === false) return "id";
  return "studio_id";
}

function toSqliteValue(
  key: string,
  value: unknown,
  booleanCols: string[] = [],
): unknown {
  if (value === null || value === undefined) return null;
  if (booleanCols.includes(key)) {
    if (typeof value === "boolean") return value ? 1 : 0;
    return value ? 1 : 0;
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return value;
}

function toPostgresRow(
  row: Record<string, unknown>,
  booleanCols: string[] = [],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (booleanCols.includes(key)) {
      out[key] = value === 1 || value === true || value === "1";
      continue;
    }
    if (key === "details_json" && typeof value === "string" && value) {
      try {
        out[key] = JSON.parse(value);
        continue;
      } catch {
        out[key] = value;
        continue;
      }
    }
    out[key] = value;
  }
  return out;
}

function quoteIdent(name: string) {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) {
    throw new Error(`非法表名: ${name}`);
  }
  return name;
}

const sqliteColumnCache = new WeakMap<DatabaseSync, Map<string, Set<string>>>();

export function listSqliteColumns(db: DatabaseSync, table: string): Set<string> {
  let byTable = sqliteColumnCache.get(db);
  if (!byTable) {
    byTable = new Map();
    sqliteColumnCache.set(db, byTable);
  }
  const cached = byTable.get(table);
  if (cached) return cached;
  const rows = db
    .prepare(`PRAGMA table_info(${quoteIdent(table)})`)
    .all() as Array<{ name: string }>;
  const cols = new Set(rows.map((r) => r.name));
  byTable.set(table, cols);
  return cols;
}

function insertRows(
  db: DatabaseSync,
  table: string,
  rows: Record<string, unknown>[],
  booleanCols: string[] = [],
) {
  if (!rows.length) return;
  const existing = listSqliteColumns(db, table);
  if (!existing.size) return;

  const prepared = rows.map((row) => pickExistingColumns(row, existing));
  const cols = Object.keys(prepared[0]!).filter((c) => existing.has(c));
  if (!cols.length) return;

  const placeholders = cols.map(() => "?").join(", ");
  const colList = cols.join(", ");
  const sql = `INSERT OR REPLACE INTO ${quoteIdent(table)} (${colList}) VALUES (${placeholders})`;
  const stmt = db.prepare(sql);
  for (const row of prepared) {
    const values = cols.map((c) => toSqliteValue(c, row[c], booleanCols));
    stmt.run(
      ...(values as Array<string | number | bigint | null | Uint8Array>),
    );
  }
}

async function fetchAll(
  supabase: SupabaseClient,
  table: string,
  filter: { column: string; value: string } | { column: string; values: string[] },
): Promise<Record<string, unknown>[]> {
  const pageSize = 1000;
  const rows: Record<string, unknown>[] = [];
  let from = 0;
  for (;;) {
    let q = supabase.from(table).select("*").range(from, from + pageSize - 1);
    if ("value" in filter) {
      q = q.eq(filter.column, filter.value);
    } else {
      if (!filter.values.length) return rows;
      q = q.in(filter.column, filter.values);
    }
    const { data, error } = await q;
    if (error) {
      if (error.code === "PGRST205" || error.message.includes("does not exist")) {
        return rows;
      }
      throw new Error(`拉取 ${table} 失败: ${error.message}`);
    }
    const batch = (data ?? []) as Record<string, unknown>[];
    rows.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

async function upsertRows(
  supabase: SupabaseClient,
  table: string,
  rows: Record<string, unknown>[],
  booleanCols: string[],
  appendOnly: boolean,
) {
  if (!rows.length) return;
  const payload = rows.map((r) => toPostgresRow(r, booleanCols));
  const chunkSize = 200;
  for (let i = 0; i < payload.length; i += chunkSize) {
    const chunk = payload.slice(i, i + chunkSize);
    const { error } = await supabase.from(table).upsert(chunk, {
      onConflict: "id",
      ...(appendOnly && { ignoreDuplicates: true }),
    });
    if (error) {
      if (error.message.startsWith("ENTITLEMENT_REQUIRED")) {
        const reason = error.message === "ENTITLEMENT_REQUIRED:roast_batches" ? "本月烘焙记录已达 Free 版 10 锅上限。"
          : error.message === "ENTITLEMENT_REQUIRED:green_bean_profiles" ? "生豆档案已达 Free 版 10 款上限。"
          : "当前套餐不支持这项业务，请查看工作室会员权限。";
        throw new StudioMembershipError("ENTITLEMENT_REQUIRED", reason);
      }
      throw new Error(`写入 ${table} 失败: ${error.message}`);
    }
  }
}

function readSqliteTable(
  db: DatabaseSync,
  table: string,
): Record<string, unknown>[] {
  try {
    return db.prepare(`SELECT * FROM ${quoteIdent(table)}`).all() as Record<
      string,
      unknown
    >[];
  } catch {
    return [];
  }
}

function readSqliteByOwner(
  db: DatabaseSync,
  table: string,
  ownerCol: "owner_id" | "id",
  ownerId: string,
): Record<string, unknown>[] {
  return db
    .prepare(
      `SELECT * FROM ${quoteIdent(table)} WHERE ${quoteIdent(ownerCol)} = ?`,
    )
    .all(ownerId) as Record<string, unknown>[];
}

const greenInventoryTables = new Set([
  "suppliers", "green_bean_profiles", "green_bean_lots", "inventory_balances",
]);

/**
 * 按工作室 studio_id 拉取共享业务数据；profiles 仍按当前用户 id。
 */
export async function pullStudioData(
  supabase: SupabaseClient,
  db: DatabaseSync,
  studioId: string,
  userId: string,
  dataOwnerId: string,
  scope?: "greenInventory",
): Promise<void> {
  db.exec("PRAGMA foreign_keys = OFF;");
  try {
    const tables = scope === "greenInventory"
      ? OWNER_TABLES.filter(({ name }) => greenInventoryTables.has(name))
      : OWNER_TABLES;
    for (const table of tables) {
      const column = studioPullFilterColumn(table);
      const value = column === "id" ? userId : studioId;
      const rows = await fetchAll(supabase, table.name, {
        column,
        value,
      });
      insertRows(db, table.name, rows, table.booleanCols);
    }

    for (const child of scope === "greenInventory" ? [] : CHILD_TABLES) {
      const parentIds = (
        db
          .prepare(`SELECT id FROM ${quoteIdent(child.parentTable)}`)
          .all() as Array<{ id: string }>
      ).map((r) => r.id);
      if (!parentIds.length) continue;

      const rows: Record<string, unknown>[] = [];
      const chunkSize = 200;
      for (let i = 0; i < parentIds.length; i += chunkSize) {
        const chunk = parentIds.slice(i, i + chunkSize);
        const part = await fetchAll(supabase, child.name, {
          column: child.fk,
          values: chunk,
        });
        rows.push(...part);
      }
      insertRows(db, child.name, rows, child.booleanCols);
    }
  } finally {
    db.exec("PRAGMA foreign_keys = ON;");
  }

  ensureDefaultLocation(db, dataOwnerId);
}

function parentIdsForChild(
  db: DatabaseSync,
  parentTable: string,
  ownerId: string,
): Set<string> {
  if (parentTable === "recipe_versions") {
    return new Set(
      (
        db
          .prepare(
            `SELECT v.id AS id FROM recipe_versions v
             JOIN recipes r ON r.id = v.recipe_id
             WHERE r.owner_id = ?`,
          )
          .all(ownerId) as Array<{ id: string }>
      ).map((r) => r.id),
    );
  }
  return new Set(
    (
      db
        .prepare(
          `SELECT id FROM ${quoteIdent(parentTable)} WHERE owner_id = ?`,
        )
        .all(ownerId) as Array<{ id: string }>
    ).map((r) => r.id),
  );
}

export function captureStudioSnapshot(db: DatabaseSync): Map<string, Map<string, string>> {
  return new Map([...OWNER_TABLES, ...CHILD_TABLES].map(({ name }) => [
    name, new Map(readSqliteTable(db, name).map((row) => [String(row.id), JSON.stringify(row)])),
  ]));
}

/**
 * 按工作室写回：业务行盖上 studio_id，本地仍以 dataOwnerId 作为 owner_id 过滤。
 */
export async function pushStudioData(
  supabase: SupabaseClient,
  db: DatabaseSync,
  studioId: string,
  dataOwnerId: string,
  before?: ReturnType<typeof captureStudioSnapshot>,
): Promise<void> {
  const changed = (table: string, rows: Record<string, unknown>[]) => {
    const previous = before?.get(table);
    return previous ? rows.filter((row) => previous.get(String(row.id)) !== JSON.stringify(row)) : rows;
  };
  async function pushChildren(parent: string) {
    for (const child of CHILD_TABLES.filter((table) => table.parentTable === parent)) {
      const parentIds = parentIdsForChild(db, parent, dataOwnerId);
      if (!parentIds.size) continue;
      const rows = readSqliteTable(db, child.name).filter((row) =>
        parentIds.has(String(row[child.fk])),
      );
      await upsertRows(
        supabase, child.name, stampStudioIdOnRows(changed(child.name, rows), studioId),
        child.booleanCols ?? [], Boolean(child.appendOnly),
      );
      await pushChildren(child.name);
    }
  }

  // A later top-level table can reference an earlier table's child (for example,
  // inventory movements reference receipt lines). Persist each parent hierarchy first.
  for (const table of OWNER_TABLES) {
    let rows = changed(table.name, readSqliteByOwner(db, table.name, table.ownerCol, dataOwnerId));
    if (table.studioScoped !== false && table.name !== "profiles") {
      rows = stampStudioIdOnRows(rows, studioId);
    }
    await upsertRows(
      supabase,
      table.name,
      rows,
      table.booleanCols ?? [],
      Boolean(table.appendOnly),
    );
    await pushChildren(table.name);
  }
}

/** @deprecated 仅兼容旧调用；请改用 pullStudioData */
export async function pullOwnerData(
  supabase: SupabaseClient,
  db: DatabaseSync,
  ownerId: string,
): Promise<void> {
  await pullStudioData(supabase, db, ownerId, ownerId, ownerId);
}

/** @deprecated 仅兼容旧调用；请改用 pushStudioData */
export async function pushOwnerData(
  supabase: SupabaseClient,
  db: DatabaseSync,
  ownerId: string,
): Promise<void> {
  await pushStudioData(supabase, db, ownerId, ownerId);
}

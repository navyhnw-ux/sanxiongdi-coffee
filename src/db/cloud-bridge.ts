/**
 * 云端快照桥：用用户 JWT 的 Supabase 客户端拉取/写回业务表，
 * 业务逻辑仍跑在内存 SQLite 上（复用既有服务），从而跨设备同步。
 * 禁止 service_role；依赖 RLS（owner_id = auth.uid()）。
 */
import type { DatabaseSync } from "node:sqlite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ensureDefaultLocation } from "@/db/client";

type OwnerTable = {
  name: string;
  /** profiles 用 id = auth.uid() */
  ownerCol: "owner_id" | "id";
  booleanCols?: string[];
  /** 只追加：push 时仅 insert，冲突忽略 */
  appendOnly?: boolean;
};

type ChildTable = {
  name: string;
  parentTable: string;
  fk: string;
  booleanCols?: string[];
  appendOnly?: boolean;
};

const OWNER_TABLES: OwnerTable[] = [
  { name: "profiles", ownerCol: "id" },
  {
    name: "suppliers",
    ownerCol: "owner_id",
  },
  {
    name: "locations",
    ownerCol: "owner_id",
    booleanCols: ["is_default"],
  },
  { name: "green_bean_profiles", ownerCol: "owner_id" },
  { name: "green_bean_lots", ownerCol: "owner_id" },
  { name: "inventory_documents", ownerCol: "owner_id" },
  { name: "inventory_balances", ownerCol: "owner_id" },
  {
    name: "inventory_movements",
    ownerCol: "owner_id",
    appendOnly: true,
  },
  { name: "audit_logs", ownerCol: "owner_id", appendOnly: true },
  { name: "roaster_machines", ownerCol: "owner_id" },
  { name: "roast_batches", ownerCol: "owner_id" },
  { name: "roasted_lots", ownerCol: "owner_id" },
  {
    name: "roast_files",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
  },
  { name: "curve_analysis_runs", ownerCol: "owner_id" },
  {
    name: "cupping_templates",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
  },
  {
    name: "cupping_sessions",
    ownerCol: "owner_id",
    booleanCols: ["quality_applied", "is_demo"],
  },
  {
    name: "roast_experiments",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
  },
  {
    name: "products",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
  },
  { name: "skus", ownerCol: "owner_id" },
  {
    name: "recipes",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
  },
  { name: "packaging_boms", ownerCol: "owner_id" },
  {
    name: "packaging_materials",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
  },
  {
    name: "finished_lots",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
  },
  {
    name: "production_runs",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
  },
  { name: "cost_entries", ownerCol: "owner_id" },
  {
    name: "customers",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
  },
  {
    name: "orders",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
  },
  { name: "finished_lot_reservations", ownerCol: "owner_id" },
  {
    name: "shipments",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
  },
  {
    name: "sales_returns",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
  },
  {
    name: "stocktakes",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
  },
  {
    name: "finished_lot_movements",
    ownerCol: "owner_id",
    appendOnly: true,
  },
  {
    name: "suggestion_runs",
    ownerCol: "owner_id",
    booleanCols: ["is_demo"],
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
    // jsonb → TEXT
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

function insertRows(
  db: DatabaseSync,
  table: string,
  rows: Record<string, unknown>[],
  booleanCols: string[] = [],
) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]!);
  const placeholders = cols.map(() => "?").join(", ");
  const colList = cols.join(", ");
  const sql = `INSERT OR REPLACE INTO ${quoteIdent(table)} (${colList}) VALUES (${placeholders})`;
  const stmt = db.prepare(sql);
  for (const row of rows) {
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
      // 表尚未 apply 时允许空：父助手 apply 前本地仍可跑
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
    if (appendOnly) {
      const { error } = await supabase.from(table).upsert(chunk, {
        onConflict: "id",
        ignoreDuplicates: true,
      });
      if (error) {
        throw new Error(`写入 ${table} 失败: ${error.message}`);
      }
    } else {
      const { error } = await supabase.from(table).upsert(chunk, {
        onConflict: "id",
      });
      if (error) {
        throw new Error(`写入 ${table} 失败: ${error.message}`);
      }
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

export async function pullOwnerData(
  supabase: SupabaseClient,
  db: DatabaseSync,
  ownerId: string,
): Promise<void> {
  db.exec("PRAGMA foreign_keys = OFF;");
  try {
    for (const table of OWNER_TABLES) {
      const rows = await fetchAll(supabase, table.name, {
        column: table.ownerCol,
        value: ownerId,
      });
      insertRows(db, table.name, rows, table.booleanCols);
    }

    // 子表：按已拉取的父 id
    for (const child of CHILD_TABLES) {
      const parentIds = (
        db
          .prepare(`SELECT id FROM ${quoteIdent(child.parentTable)}`)
          .all() as Array<{ id: string }>
      ).map((r) => r.id);
      if (!parentIds.length) continue;

      // .in() 分块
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

  ensureDefaultLocation(db, ownerId);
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

export async function pushOwnerData(
  supabase: SupabaseClient,
  db: DatabaseSync,
  ownerId: string,
): Promise<void> {
  for (const table of OWNER_TABLES) {
    const rows = readSqliteByOwner(db, table.name, table.ownerCol, ownerId);
    await upsertRows(
      supabase,
      table.name,
      rows,
      table.booleanCols ?? [],
      Boolean(table.appendOnly),
    );
  }

  for (const child of CHILD_TABLES) {
    const parentIds = parentIdsForChild(db, child.parentTable, ownerId);
    if (!parentIds.size) continue;
    const rows = readSqliteTable(db, child.name).filter((r) =>
      parentIds.has(String(r[child.fk])),
    );
    await upsertRows(
      supabase,
      child.name,
      rows,
      child.booleanCols ?? [],
      Boolean(child.appendOnly),
    );
  }
}

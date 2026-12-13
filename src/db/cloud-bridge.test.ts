import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  captureStudioSnapshot,
  listSqliteColumns,
  pullStudioData,
  pushStudioData,
  studioPullFilterColumn,
} from "./cloud-bridge";
import { openMemoryDatabase } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";
import { createLotBundle, getDefaultLocation } from "@/services/catalog-service";
import { createGoodsReceiptDraft, postInventoryDocument } from "@/services/inventory-service";
import type { SupabaseClient } from "@supabase/supabase-js";
import { pickExistingColumns } from "@/lib/studio-access";

describe("cloud-bridge / studio_id 拉取边界", () => {
  it("业务表按 studio_id 过滤，profiles 按 id", () => {
    expect(
      studioPullFilterColumn({ name: "green_bean_lots", studioScoped: true }),
    ).toBe("studio_id");
    expect(
      studioPullFilterColumn({ name: "inventory_balances", studioScoped: true }),
    ).toBe("studio_id");
    expect(
      studioPullFilterColumn({ name: "profiles", studioScoped: false }),
    ).toBe("id");
  });

  it("插入前丢弃 SQLite 没有的 studio_id，避免列不匹配崩溃", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(`
      CREATE TABLE suppliers (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        name TEXT
      );
    `);
    const cols = listSqliteColumns(db, "suppliers");
    expect(cols.has("owner_id")).toBe(true);
    expect(cols.has("studio_id")).toBe(false);

    const filtered = pickExistingColumns(
      {
        id: "s1",
        owner_id: "owner-1",
        name: "供应商甲",
        studio_id: "studio-xyz",
      },
      cols,
    );
    expect(filtered).toEqual({
      id: "s1",
      owner_id: "owner-1",
      name: "供应商甲",
    });

    const placeholders = Object.keys(filtered)
      .map(() => "?")
      .join(", ");
    const colList = Object.keys(filtered).join(", ");
    expect(() => {
      db.prepare(
        `INSERT INTO suppliers (${colList}) VALUES (${placeholders})`,
      ).run(
        ...(Object.values(filtered) as Array<
          string | number | bigint | null | Uint8Array
        >),
      );
    }).not.toThrow();

    const row = db
      .prepare("SELECT * FROM suppliers WHERE id = ?")
      .get("s1") as Record<string, unknown>;
    expect(row.name).toBe("供应商甲");
    expect(row).not.toHaveProperty("studio_id");
  });
});

it("bounds parallel workspace reads while keeping user and studio filters", async () => {
  const db = openMemoryDatabase();
  const filters: Array<{ table: string; column: string; value: string }> = [];
  let pending = 0;
  let peak = 0;
  const supabase = {
    from: (table: string) => ({
      select: () => ({
        range: () => ({
          eq: async (column: string, value: string) => {
            filters.push({ table, column, value });
            pending += 1;
            peak = Math.max(peak, pending);
            await Promise.resolve();
            pending -= 1;
            return { data: [], error: null };
          },
        }),
      }),
    }),
  } as unknown as SupabaseClient;

  try {
    await pullStudioData(supabase, db, "studio-a", "user-a", LOCAL_OWNER_ID);
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(6);
    expect(filters.find(({ table }) => table === "profiles"))
      .toEqual({ table: "profiles", column: "id", value: "user-a" });
    expect(filters.some(({ table }) => table === "inventory_balances")).toBe(true);
    expect(filters.filter(({ table }) => table !== "profiles").every(
      ({ column, value }) => column === "studio_id" && value === "studio-a",
    )).toBe(true);
  } finally {
    db.close();
  }
});

it("pushes a receipt line before the inventory movement that references it", async () => {
  const db = openMemoryDatabase();
  try {
    const lot = createLotBundle(db, {
      supplierName: "Synthetic supplier",
      profileName: "Synthetic receipt",
      originCountry: "Ethiopia",
      supplierLotCode: "BRIDGE-RECEIPT",
    });
    if (!lot.ok) throw new Error(lot.error.message);
    const location = getDefaultLocation(db);
    if (!location) throw new Error("missing location");
    const before = captureStudioSnapshot(db);
    const draft = createGoodsReceiptDraft(db, {
      idempotencyKey: "bridge-receipt-01",
      lines: [{ greenBeanLotId: lot.value.lot.id, locationId: location.id, quantityGrams: 1000, qualityStatus: "pending" }],
    });
    if (!draft.ok) throw new Error(draft.error.message);
    expect(postInventoryDocument(db, { documentId: draft.value.document.id }).ok).toBe(true);

    const writes: string[] = [];
    const supabase = {
      from: (table: string) => ({ upsert: async () => { writes.push(table); return { error: null }; } }),
    } as unknown as SupabaseClient;
    await pushStudioData(supabase, db, "studio-a", LOCAL_OWNER_ID, before);
    expect(writes).not.toContain("suppliers");
    expect(writes).not.toContain("green_bean_lots");
    expect(writes.filter((table) => ["inventory_documents", "inventory_document_lines", "inventory_movements"].includes(table)))
      .toEqual(["inventory_documents", "inventory_document_lines", "inventory_movements"]);
  } finally {
    db.close();
  }
});

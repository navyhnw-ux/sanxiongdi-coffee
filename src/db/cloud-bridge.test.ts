import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  listSqliteColumns,
  studioPullFilterColumn,
} from "./cloud-bridge";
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

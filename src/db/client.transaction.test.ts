import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { err, ok } from "@/domain/result";
import { withTransaction } from "@/db/client";

function openScratch() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE items (
      id TEXT PRIMARY KEY,
      qty INTEGER NOT NULL
    );
  `);
  return db;
}

describe("withTransaction Result semantics (P0-1)", () => {
  it("rolls back writes when callback returns Result.err", () => {
    const db = openScratch();
    const result = withTransaction(db, () => {
      db.prepare(`INSERT INTO items (id, qty) VALUES (?, ?)`).run("a", 1);
      return err("INSUFFICIENT_STOCK", "模拟中途失败");
    });
    expect(result.ok).toBe(false);
    const rows = db.prepare(`SELECT * FROM items`).all();
    expect(rows).toHaveLength(0);
  });

  it("commits writes when callback returns Result.ok", () => {
    const db = openScratch();
    const result = withTransaction(db, () => {
      db.prepare(`INSERT INTO items (id, qty) VALUES (?, ?)`).run("a", 2);
      return ok({ id: "a" });
    });
    expect(result.ok).toBe(true);
    const rows = db.prepare(`SELECT * FROM items`).all() as Array<{
      id: string;
      qty: number;
    }>;
    expect(rows).toEqual([{ id: "a", qty: 2 }]);
  });

  it("rolls back and rethrows when callback throws", () => {
    const db = openScratch();
    expect(() =>
      withTransaction(db, () => {
        db.prepare(`INSERT INTO items (id, qty) VALUES (?, ?)`).run("a", 1);
        throw new Error("boom");
      }),
    ).toThrow("boom");
    expect(db.prepare(`SELECT * FROM items`).all()).toHaveLength(0);
  });

  it("commits non-Result return values", () => {
    const db = openScratch();
    const value = withTransaction(db, () => {
      db.prepare(`INSERT INTO items (id, qty) VALUES (?, ?)`).run("b", 3);
      return 42;
    });
    expect(value).toBe(42);
    expect(db.prepare(`SELECT * FROM items`).all()).toHaveLength(1);
  });
});

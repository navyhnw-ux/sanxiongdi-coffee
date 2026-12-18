import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { quoteFromCatalog } from "./pricing";

it.each([0, -1, 1.5, NaN])("rejects an unpriced SKU in a mixed cart (%s)", price => {
  const result = quoteFromCatalog(skuId => ({
    skuId, productId: skuId, productName: skuId, name: skuId, unitLabel: "袋",
    netWeightGrams: 100, priceMinor: skuId === "a" ? 500 : price,
    minOrderQty: 1, availability: "in_stock",
  }), [{skuId:"a",quantity:1},{skuId:"b",quantity:1}]);
  expect(result.ok).toBe(false);
});

it("keeps history, rolls back the mixed order and allows a priced order", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create table mp_order_items(unit_price_minor integer not null, note text);
      insert into mp_order_items values(0,'legacy');
      create table stock(bags integer); insert into stock values(2);`);
    await db.exec(readFileSync("supabase/migrations/20261218081000_mp_order_positive_price.sql","utf8"));
    await db.exec("update mp_order_items set note='archived'");
    await expect(db.transaction(async tx => {
      await tx.exec("update stock set bags=0; insert into mp_order_items values(500,'first'),(0,'second')");
    })).rejects.toThrow("PRODUCT_UNAVAILABLE");
    expect((await db.query("select bags from stock")).rows).toEqual([{bags:2}]);
    await db.exec("insert into mp_order_items values(500,'paid')");
    await expect(db.exec("update mp_order_items set unit_price_minor=0 where note='paid'")).rejects.toThrow("PRODUCT_UNAVAILABLE");
    expect((await db.query("select note from mp_order_items order by note")).rows).toEqual([{note:'archived'},{note:'paid'}]);
  } finally { await db.close(); }
}, 20000);

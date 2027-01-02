import assert from "node:assert/strict";
import { it } from "node:test";
import { MENU_PRODUCTS } from "../../../../src/domain/mp/menu-catalog.ts";
import { BRAND_ENTRIES } from "./brand-shelf.ts";

// Test-only comparison. Do not bundle the server catalogue into WeChat.
it("小程序参考菜单与 OS 按商品 ID 核对名称、规格、单位、重量和分价", () => {
  const reference = BRAND_ENTRIES.filter(entry => entry.source === "official-menu");
  assert.deepEqual(reference.map(row => row.id).sort(), MENU_PRODUCTS.map(row => row.productId).sort());
  for (const product of MENU_PRODUCTS) {
    const entry = reference.find(item => item.id === product.productId)!;
    assert.equal(entry.name, product.name);
    assert.deepEqual(entry.officialPrices, product.skus.map(sku => ({
      grams: sku.netWeightGrams, unitLabel: sku.unitLabel, label: sku.name, priceMinor: sku.priceMinor,
    })), product.productId);
  }
});

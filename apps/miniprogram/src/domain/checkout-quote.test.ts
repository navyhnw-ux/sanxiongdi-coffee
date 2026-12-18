import assert from "node:assert/strict";
import { it } from "node:test";
import { checkQuote } from "./checkout-quote.ts";
import { filterShelf, presentShelf } from "./brand-shelf.ts";
import { readCheckout } from "./checkout-attempt.ts";

const items = [{ skuId: "a", quantity: 2 }];
const line = { ...items[0], productName: "fixture", name: "sku", unitPriceMinor: 225, unitPriceText: "¥2.25",
  lineTotalMinor: 450, lineTotalText: "¥4.50", availability: "in_stock" as const };
const quote = { lines: [line], subtotalMinor: 450, subtotalText: "¥4.50", shippingFeeMinor: 0, shippingFeeText: "¥0.00",
  totalMinor: 450, totalText: "¥4.50", sellable: true, issues: [] };

it("只放行原始购物袋的有效报价，允许免运费", () => {
  assert.deepEqual(checkQuote(quote, items), quote);
  for (const bad of [{ lines: [] }, { totalMinor: 0 }, { shippingFeeMinor: -1 }, { totalText: "¥2.25" }]) {
    assert.throws(() => checkQuote({ ...quote, ...bad }, items));
  }
  for (const bad of [{ unitPriceMinor: 0 }, { unitPriceText: "" }, { skuId: "b" }, { quantity: 1 }, { lineTotalMinor: 0 }]) {
    assert.throws(() => checkQuote({ ...quote, lines: [{ ...line, ...bad }] }, items));
  }
  assert.throws(() => checkQuote({ ...quote, lines: [line, line] }, [...items, ...items]));
});
it("可售标记不能覆盖缺货、库存未知或服务端问题", () => {
  for (const availability of ["out_of_stock", undefined] as const) {
    assert.equal(checkQuote({ ...quote, lines: [{ ...line, availability }] }, items).sellable, false);
  }
  assert.equal(checkQuote({ ...quote, issues: [{ skuId: "a", message: "缺货" }] }, items).sellable, false);
  assert.equal(checkQuote({ ...quote, sellable: false }, items).sellable, false);
});
it("拒绝恢复旧版零金额未确认单", () => {
  const order = { storageKey: "a", key: "k", data: { items, addressId: "x", buyerNote: "", expectedTotalMinor: 0 } };
  assert.throws(() => readCheckout({getStorageSync: () => JSON.stringify(order), setStorageSync() {}, removeStorageSync() {}}, "a"));
});
it("在售筛选排除库存待确认、缺货与未定价项", () => {
  const rows = presentShelf([
    { productId: "rock_blend_1", name: "a", priceFromText: "¥2.25" },
    { productId: "rock_blend_2", name: "b", priceFromText: "¥2.25", availability: "out_of_stock" },
    { productId: "other", name: "c", priceFromText: "¥0.00", availability: "in_stock" },
    { productId: "active", name: "d", priceFromText: "¥2.25", availability: "in_stock" },
  ]);
  assert.deepEqual(filterShelf(rows, {kind:"all",offer:"sellable",group:"",flavor:"",q:""}).map(r=>r.serverProductId),["active"]);
});

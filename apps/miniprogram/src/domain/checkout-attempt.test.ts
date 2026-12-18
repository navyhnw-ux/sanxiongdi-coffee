import assert from "node:assert/strict";
import { it } from "node:test";
import { finishCheckout, protectCheckout, readCheckout } from "./checkout-attempt.ts";

const order = {
  storageKey: "store-A/account-1",
  key: "order-1",
  data: { items: [{ skuId: "sku", quantity: 1 }], addressId: "address", buyerNote: "", expectedTotalMinor: 2300 },
};
function storage() {
  const values = new Map<string, string>();
  return {
    getStorageSync: (key: string) => values.get(key) ?? "",
    setStorageSync: (key: string, raw: string) => { values.set(key, raw); },
    removeStorageSync: (key: string) => { values.delete(key); },
  };
}
it("断网后重放完全相同的原单，其他结算页不能覆盖或清除", () => {
  const store = storage();
  const scope = order.storageKey;
  protectCheckout(store, scope, order);
  protectCheckout(store, scope, readCheckout(store, scope)!);
  for (const next of [{ ...order, key: "new" }, { ...order, data: { ...order.data, expectedTotalMinor: 3200 } }]) {
    assert.throws(() => protectCheckout(store, scope, next));
    assert.equal(finishCheckout(store, next), false);
    assert.deepEqual(readCheckout(store, scope), order);
  }
  assert(finishCheckout(store, order));
  assert.equal(readCheckout(store, scope), null);
});
it("不同账号和店铺不得复用上次提交", () => {
  const store = storage();
  for (const scope of ["store-A/account-2", "store-B/account-1"]) {
    assert.throws(() => protectCheckout(store, scope, order));
    store.setStorageSync(scope, JSON.stringify(order));
    assert.throws(() => readCheckout(store, scope));
  }
});
it("损坏、缺报价、静默写失败都停止下单", () => {
  const store = storage();
  const scope = order.storageKey;
  assert.throws(() => protectCheckout({ ...store, setStorageSync() {} }, scope, order));
  for (const raw of ["{", "null", JSON.stringify({ ...order, data: {} })]) {
    store.setStorageSync(scope, raw);
    assert.throws(() => protectCheckout(store, scope, order));
    assert.equal(store.getStorageSync(scope), raw);
  }
});

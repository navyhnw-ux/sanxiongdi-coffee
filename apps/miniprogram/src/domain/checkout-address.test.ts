import assert from "node:assert/strict";
import { it } from "node:test";
import { deliveryAddress } from "./checkout-address.ts";

const home = { id: "h", name: "收件人", phone: "", province: "", city: "", district: "", detail: "家", isDefault: true };
const work = { ...home, id: "w", detail: "办公室", isDefault: false };
const choice = { scope: "A", id: work.id };
it("无地址时不指定收件人，有地址时优先默认项", () => {
  assert.equal(deliveryAddress([], "A", null), null);
  assert.equal(deliveryAddress([work, home], "A", null), home);
  assert.equal(deliveryAddress([work], "A", null), work);
});
it("单次选址不改默认地址，返回时使用更新后的地址", () => {
  const updated = { ...work, detail: "新办公室" };
  assert.equal(deliveryAddress([home, updated], "A", choice), updated);
  assert.equal(home.isDefault, true);
  assert.equal(updated.isDefault, false);
});
it("选中地址失效时不能自动换地址，账号或门店变化后忽略旧选择", () => {
  assert.equal(deliveryAddress([home], "A", choice), null);
  assert.equal(deliveryAddress([home, work], "B", choice), home);
});

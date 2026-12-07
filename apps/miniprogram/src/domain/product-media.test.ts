import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { productFrames, retryLeavesOrderUnconfirmed } from "./product-media.ts";

describe("product media adapter", () => {
  it("ships without photographs until a real path is registered", () => {
    for (const frame of productFrames("ethiopia_sidama")) {
      assert.equal(frame.src, undefined);
    }
    assert.deepEqual(productFrames("missing").map((frame) => frame.label), ["包装", "熟豆", "杯测"]);
  });
});

describe("uncertain checkout", () => {
  it("does not claim the server already deduped the order", () => {
    const text = retryLeavesOrderUnconfirmed("网络异常，请重试");
    assert.equal(text.includes("已经成功建单"), false);
    assert.equal(text.includes("不会重复"), false);
    assert.equal(text.includes("订单列表"), true);
  });
});

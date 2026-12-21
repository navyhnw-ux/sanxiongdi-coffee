import { existsSync } from "node:fs";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { productFrames, retryLeavesOrderUnconfirmed } from "./product-media.ts";

describe("product media adapter", () => {
  it("matches all sixteen named coffees to three distinct bundled WebP assets", () => {
    const ids = ["ethiopia_sidama","ethiopia_yirgacheffe","kenya_nyeri","rwanda_nyamasheke","colombia_huila","guatemala_antigua","costarica_tarrazu","brazil_cerrado","indonesia_sumatra","china_baoshan","rock_blend_1","rock_blend_2","spark_blend","kitano_blend","morning_blend","deep_alley_blend"];
    const paths = ids.flatMap((id) => productFrames(id).map((frame) => frame.src));
    assert.equal(new Set(paths).size, 48);
    assert.ok(paths.every((src) => src && existsSync(new URL("../" + src.slice(1), import.meta.url))));
    assert.ok(productFrames("blind_box").every((frame) => !frame.src));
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

import { detailGallery } from "./product-media.ts";
import { retailShelf, productScene } from "./brand-shelf.ts";

it("binds 42 unpriced media slots to the seven menu IDs, never to a scan URL", () => {
  const rows = retailShelf([{ productId: "extra", name: "extra", priceFromText: "¥1.00", availability: "in_stock" }]);
  assert.equal(rows.length, 7);
  assert.ok(rows.every(row => !row.serverPriceText && !row.officialPrices.length && row.purchaseBlock));
  const paths = rows.flatMap(row => detailGallery(row.id, "https://cdn.example.test/v12"));
  assert.equal(new Set(paths).size, 42);
  assert.deepEqual(detailGallery("blind_box", ""), []);
  assert.deepEqual(detailGallery("../other", "https://cdn.example.test/v12"), []);
  assert.equal(productScene("id%3Drock_blend_1"), "rock_blend_1");
  for (const scene of ["https://example.test", "extra", "kenya_nyeri", "%"]) assert.equal(productScene(scene), "");
});

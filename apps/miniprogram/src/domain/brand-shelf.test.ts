import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BRAND_ENTRIES,
  confirmedCatalogGap,
  filterShelf,
  findBrandByName,
  flavorOptions,
  officialPriceText,
  presentShelf,
} from "./brand-shelf.ts";
import { decidePurchase } from "./commerce-guards.ts";
import { describePayment } from "./payment-copy.ts";
import { readSceneToken } from "./scene-token.ts";
import { buildTraceTimeline } from "./trace-timeline.ts";

describe("official menu prices", () => {
  it("keeps the confirmed retail bands and the blind box", () => {
    const price = (id: string) => BRAND_ENTRIES.find((item) => item.id === id)?.officialPrices?.map((item) => item.priceMinor);
    assert.deepEqual(price("rock_blend_1"), [4580, 6600, 10800]);
    assert.deepEqual(price("rock_blend_2"), [4580, 6600, 10800]);
    assert.deepEqual(price("spark_blend"), [5280, 7650, 12500]);
    assert.deepEqual(price("kitano_blend"), [5280, 7650, 12500]);
    assert.deepEqual(price("ethiopia_sidama"), [5880, 8400, 13800]);
    assert.deepEqual(price("ethiopia_yirgacheffe"), [5880, 8400, 13500]);
    assert.deepEqual(price("blind_box"), [1990]);
    assert.equal(officialPriceText({ grams: 227, unitLabel: "袋", label: "227g", priceMinor: 4580 }), "¥45.80");
  });

  it("does not price brand-site candidates or publish blend components", () => {
    const candidates = BRAND_ENTRIES.filter((item) => item.source === "brand-site");
    assert.ok(candidates.length >= 8);
    for (const item of candidates) assert.equal(item.officialPrices, undefined);
    const mamba = BRAND_ENTRIES.find((item) => item.id === "site_mamba_blend");
    const serialized = JSON.stringify(mamba);
    assert.equal(serialized.includes("曼特宁"), false);
    assert.equal(serialized.includes("巴西"), false);
    assert.equal(serialized.includes("配比"), false);
  });

  it("keeps the washed Yirgacheffe listing distinct from the menu item", () => {
    const menu = findBrandByName("应季 · 埃塞耶加雪菲");
    const site = findBrandByName("埃塞俄比亚 耶加雪菲（水洗）");
    assert.equal(menu?.id, "ethiopia_yirgacheffe");
    assert.equal(site?.id, "site_yirgacheffe_washed");
    assert.equal(menu?.process, undefined);
    assert.equal(site?.process, "水洗");
  });

  it("reports the confirmed gap instead of inventing the 16th names", () => {
    const gap = confirmedCatalogGap();
    assert.equal(gap.blends < 6 || gap.singles < 10, true);
    assert.equal(gap.blindBoxes, 1);
  });
});

describe("shelf purchase boundary", () => {
  it("maps a storefront name onto the menu item and blocks candidates", () => {
    const rows = presentShelf([
      { productId: "sku-rock", name: "经济 · 岩石拼配 1", priceFromText: "¥45.80", availability: "in_stock", priceKind: "retail" },
    ]);
    const rock = rows.find((item) => item.id === "rock_blend_1");
    const sidama = rows.find((item) => item.id === "ethiopia_sidama");
    const kenya = rows.find((item) => item.id === "site_kenya_aa");
    assert.equal(rock?.offer, "sellable");
    assert.equal(rock?.serverPriceText, "¥45.80");
    assert.equal(rock?.officialPrices.length, 0);
    assert.equal(sidama?.offer, "menu_unmapped");
    assert.equal(sidama?.officialPrices[0]?.priceMinor, 5880);
    assert.equal(kenya?.offer, "candidate");
    assert.equal(kenya?.officialPrices.length, 0);
    assert.equal(kenya?.serverPriceText, undefined);
    assert.equal(decidePurchase({ offer: "candidate", loggedIn: true, intent: "add", quantity: 1 }).ok, false);
    assert.equal(decidePurchase({ offer: "menu_unmapped", loggedIn: true, intent: "checkout", quantity: 1 }).ok, false);
    assert.equal(decidePurchase({
      offer: "sellable",
      availability: "out_of_stock",
      loggedIn: true,
      intent: "add",
      quantity: 1,
    }).ok, false);
    assert.deepEqual(decidePurchase({
      offer: "sellable",
      availability: "in_stock",
      loggedIn: false,
      intent: "checkout",
      quantity: 1,
    }), { ok: false, code: "login", reason: "登录后才能结算。" });
  });

  it("hides a wholesale price from a retail viewer and hides menu prices from a wholesale viewer", () => {
    const hidden = presentShelf([
      { productId: "b2b-1", name: "经济 · 岩石拼配 1", priceFromText: "¥30.00", priceKind: "b2b", availability: "in_stock" },
    ], { b2bStatus: "none" });
    const rock = hidden.find((item) => item.id === "rock_blend_1");
    assert.equal(rock?.hidePrice, true);
    assert.equal(rock?.serverPriceText, undefined);
    assert.equal(decidePurchase({ offer: rock?.offer ?? "none", hidePrice: true, loggedIn: true, intent: "add", quantity: 1 }).ok, false);

    const wholesale = presentShelf([], { b2bStatus: "active" });
    const sidama = wholesale.find((item) => item.id === "ethiopia_sidama");
    assert.equal(sidama?.officialPrices.length, 0);
  });

  it("filters by confirmed flavor without inventing a match", () => {
    const rows = presentShelf([]);
    assert.equal(flavorOptions(rows).includes("茉莉花"), true);
    const filtered = filterShelf(rows, { kind: "single", offer: "candidate", flavor: "茉莉花", group: "", q: "盖德奥" });
    assert.deepEqual(filtered.map((item) => item.id), ["site_yirgacheffe_washed"]);
    assert.equal(filterShelf(rows, { kind: "all", offer: "all", flavor: "不存在的风味", group: "", q: "" }).length, 0);
  });
});

describe("payment copy", () => {
  it("never allows a client payment and does not treat paid as WeChat success", () => {
    for (const status of ["offline_pending", "cancelled", "failed", "timeout", "refunded", "paid", "mystery"]) {
      const copy = describePayment(status, "已支付");
      assert.equal(copy.allowPay, false);
      assert.equal(copy.title.includes("微信收款成功"), false);
    }
    assert.equal(describePayment("paid").tone, "warning");
    assert.match(describePayment("offline_pending").title, /未付款/);
    assert.equal(describePayment("failed").tone, "danger");
  });
});

describe("trace timeline", () => {
  it("fills missing stages with 暂无记录 and drops scores, recipes and curves", () => {
    const view = buildTraceTimeline([
      { stage: "packed", title: "包装完成", occurredAt: "2026-12-01", note: "完成装袋" },
      { stage: "cupping", title: "杯测 86.5 分", note: "茉莉" },
      { stage: "roast", title: "烘焙完成", note: "曲线与排产见内部" },
      { stage: "secret", title: "拼配配比 40%", note: "不应出现" },
    ]);
    const pack = view.stages.find((item) => item.id === "pack");
    const cup = view.stages.find((item) => item.id === "cupping");
    const roast = view.stages.find((item) => item.id === "roast");
    const origin = view.stages.find((item) => item.id === "origin");
    assert.equal(view.stages.length, 8);
    assert.equal(pack?.state, "recorded");
    assert.equal(pack?.records[0]?.note, "完成装袋");
    assert.equal(cup?.state, "empty");
    assert.equal(cup?.emptyLabel, "暂无记录");
    assert.equal(roast?.records[0]?.note, undefined);
    assert.equal(roast?.records[0]?.title, "烘焙完成");
    assert.equal(origin?.state, "empty");
    assert.equal(JSON.stringify(view).includes("86.5"), false);
    assert.equal(JSON.stringify(view).includes("配比"), false);
    assert.equal(JSON.stringify(view).includes("曲线"), false);
  });
});

describe("scene token", () => {
  it("accepts only a short token", () => {
    const token = "Abcd1234_-Abcd1234_-Abcd";
    assert.equal(token.length >= 22 && token.length <= 32, true);
    assert.deepEqual(readSceneToken(token), { ok: true, token });
    assert.deepEqual(readSceneToken(`https://tbcoffeeos.com/t?scene=${token}`), { ok: true, token });
    assert.equal(readSceneToken(`{"lot":"${token}"}`).ok, false);
    assert.equal(readSceneToken("a".repeat(40)).ok, false);
    assert.equal(readSceneToken("scene=short").ok, false);
  });
});

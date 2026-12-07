import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { availableFlavorGroups, configureBrandCatalog, filterShelf, presentShelf, resetBrandCatalog, type BrandEntry } from "./brand-shelf.ts";
import { readCatalogIntent } from "./catalog-intent.ts";
import { explainFailure, gateCheckout, serverTotalWins, submitOutcome } from "./failure.ts";
import { describePayment } from "./payment-copy.ts";

describe("request failures", () => {
  it("keeps retry, stock, delist, login, 503 and server price distinct", () => {
    assert.equal(explainFailure("NETWORK").retryable, true);
    assert.equal(explainFailure("TIMEOUT").message.includes("超时"), true);
    assert.equal(explainFailure("SERVICE_UNAVAILABLE").retryable, true);
    assert.equal(explainFailure("INSUFFICIENT_STOCK").retryable, false);
    assert.equal(explainFailure("PRODUCT_UNAVAILABLE").message.includes("下架"), true);
    assert.equal(explainFailure("UNAUTHENTICATED").message.includes("登录"), true);
    assert.equal(explainFailure("PRICE_CHANGED").message.includes("服务端"), true);
    assert.equal(explainFailure("PAYMENT_NOT_CONFIGURED").message.includes("没有支付成功"), true);
    assert.deepEqual(serverTotalWins(4580, 5280), { changed: true, minor: 5280 });
    assert.equal(serverTotalWins(4580, 4580).changed, false);
  });

  it("does not turn payment cancel, failure or pending into success", () => {
    for (const status of ["offline_pending", "cancelled", "failed", "timeout", "refunded"]) {
      const copy = describePayment(status);
      assert.equal(copy.allowPay, false);
      assert.equal(copy.title.includes("支付成功"), false);
    }
  });

  it("blocks a second in-flight submit and asks login before checkout", () => {
    assert.equal(gateCheckout({
      inFlight: true, completed: false, loggedIn: true, hasAttempt: true, cartMatchesQuote: true, sellable: true, hasAddress: true,
    }), "busy");
    assert.equal(gateCheckout({
      inFlight: false, completed: false, loggedIn: false, hasAttempt: false, cartMatchesQuote: true, sellable: true, hasAddress: true,
    }), "login");
    assert.equal(gateCheckout({
      inFlight: false, completed: true, loggedIn: true, hasAttempt: false, cartMatchesQuote: true, sellable: true, hasAddress: true,
    }), "reopen");
    assert.equal(gateCheckout({
      inFlight: false, completed: false, loggedIn: true, hasAttempt: false, cartMatchesQuote: false, sellable: true, hasAddress: true,
    }), "stale-cart");
    assert.equal(submitOutcome("PRICE_CHANGED"), "reload-quote");
    assert.equal(submitOutcome("INSUFFICIENT_STOCK"), "reload-quote");
    assert.equal(submitOutcome("SESSION_EXPIRED"), "sign-in");
    assert.equal(submitOutcome("IDEMPOTENCY_MISMATCH"), "check-orders");
    assert.equal(submitOutcome("NETWORK"), "unconfirmed");
    assert.equal(submitOutcome("TIMEOUT"), "unconfirmed");
  });
});

describe("home catalog intent", () => {
  it("accepts only known filters", () => {
    assert.deepEqual(readCatalogIntent(JSON.stringify({ kind: "blend", offer: "sellable", group: "floral" })), {
      kind: "blend", offer: "sellable", group: "floral",
    });
    assert.equal(readCatalogIntent("{\"kind\":\"recipe\"}"), null);
    assert.equal(readCatalogIntent("not-json"), null);
  });
});

describe("replaceable brand catalog", () => {
  it("uses only the configured entries and restores the confirmed list", () => {
    const replacement: BrandEntry = {
      id: "future_only",
      name: "待接入豆单",
      nameEn: "Future",
      kind: "single",
      source: "brand-site",
      flavors: [],
      aliases: ["待接入豆单"],
    };
    configureBrandCatalog([replacement]);
    try {
      assert.deepEqual(presentShelf([]).map((row) => row.id), ["future_only"]);
    } finally {
      resetBrandCatalog();
    }
    assert.equal(presentShelf([]).some((row) => row.id === "ethiopia_sidama"), true);
    assert.equal(presentShelf([]).some((row) => row.id === "future_only"), false);
  });

  it("groups only flavors that already exist on a coffee", () => {
    const rows = presentShelf([]);
    const groups = availableFlavorGroups(rows);
    const known = new Set(rows.flatMap((row) => row.flavors));
    for (const group of groups) {
      assert.ok(group.flavors.length > 0);
      for (const flavor of group.flavors) assert.equal(known.has(flavor), true);
    }
    const floral = filterShelf(rows, { kind: "all", offer: "all", flavor: "", group: "floral", q: "" });
    assert.ok(floral.every((row) => row.flavors.includes("茉莉花") || row.flavors.includes("伯爵红茶")));
    assert.equal(filterShelf(rows, { kind: "all", offer: "all", flavor: "", group: "missing", q: "" }).length, 0);
  });
});

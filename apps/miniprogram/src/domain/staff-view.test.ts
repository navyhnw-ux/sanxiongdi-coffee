import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesSearch, parseGrams, weight } from "./staff-view.ts";

test("staff search matches lot code, name and Chinese origin", () => {
  assert.equal(matchesSearch("  abc-1 ", "ABC-123", "巴西"), true);
  assert.equal(matchesSearch("西达摩", "埃塞俄比亚 西达摩", null), true);
  assert.equal(matchesSearch("other", undefined, "ABC-123"), false);
});
test("staff weight preserves integer grams and kg display", () => {
  assert.equal(weight(750), "750 g");
  assert.equal(weight(1500), "1.5 kg");
  assert.equal(weight(10000), "10 kg");
  assert.equal(weight(10001), "10.001 kg");
});
test("staff scale target rejects invalid or fractional weight", () => {
  for (const value of ["", "-1", "0", "1.5", "1e3", "10000001", "Infinity"]) assert.equal(parseGrams(value), null);
  assert.equal(parseGrams(" 227 "), 227);
});

import { resendSeconds } from "./staff-view.ts";
test("resend cooldown rounds partial seconds up and expires after suspension", () => {
  assert.equal(resendSeconds(61000, 1000), 60);
  assert.equal(resendSeconds(61000, 60999), 1);
  assert.equal(resendSeconds(61000, 61000), 0);
  assert.equal(resendSeconds(61000, 300000), 0);
});

import { receiptEstimate, weighingFeedback } from "./staff-view.ts";
test("weighing gives an actionable difference only for valid whole grams", () => {
  assert.equal(weighingFeedback(undefined, 100), "待称量");
  assert.equal(weighingFeedback("090", 100), "还需添加 10 g");
  assert.equal(weighingFeedback("120", 100), "超出目标 20 g");
  assert.equal(weighingFeedback("100", 100), "已达目标");
  assert.match(weighingFeedback("1.25", 100), /正整数/);
});
test("receipt estimate keeps blank distinct from zero and formats minor units", () => {
  assert.equal(receiptEstimate("100", ""), "");
  assert.equal(receiptEstimate("100", "0"), "预计采购成本 ¥0.00");
  assert.equal(receiptEstimate("101", "3"), "预计采购成本 ¥3.03");
  assert.match(receiptEstimate("101", "10000001"), /整数/);
  assert.equal(receiptEstimate("-10", "3"), "");
});

import { stockQueue } from "./staff-view.ts";
test("work queue preserves lot identity and independently counts holds even with released stock", () => {
  const mixed = { pending: 250, quarantined: 100, available: 50 };
  const empty = { pending: 0, quarantined: 0, available: 0 };
  const lots = [mixed, empty];
  assert.equal(stockQueue(lots, "待检")[0], mixed);
  assert.deepEqual(stockQueue(lots, "隔离"), [mixed]);
  assert.deepEqual(stockQueue(lots, "无可用"), [empty]);
  assert.deepEqual(stockQueue([], "待检"), []);
  assert.deepEqual(stockQueue(lots, "全部"), [mixed, empty]);
});

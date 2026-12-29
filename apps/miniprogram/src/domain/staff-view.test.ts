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

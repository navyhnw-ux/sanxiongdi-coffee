import { expect, it } from "vitest";
import { persistCounterAttempt, restoreCounterAttempt } from "./tablet-attempt-storage";
import type { CounterAttempt } from "./tablet-counter";

const draft = { studioId: "A", body: "original", quantityBags: 1, finishedLotId: "lot", productName: "bean" };
const first: CounterAttempt = {
  clientKey: "request", reserveKey: "reserve", shipKey: "ship", orderId: null, phase: "creating", draft,
};

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
  };
}

it("挂起后恢复为待核对，建单和履约沿用同一组键及原始报文", () => {
  const store = memory();
  persistCounterAttempt(store, "A", first);
  expect(restoreCounterAttempt(store, "A")).toEqual({ ...first, phase: "unconfirmed" });
  expect(restoreCounterAttempt(store, "B")).toBeNull();
  for (const changed of [null, { ...first, clientKey: "new" }, { ...first, shipKey: "new" },
    { ...first, draft: { ...draft, body: "new" } }]) {
    expect(() => persistCounterAttempt(store, "A", changed)).toThrow();
  }
  const open: CounterAttempt = { ...first, orderId: "server", phase: "open" };
  persistCounterAttempt(store, "A", open);
  persistCounterAttempt(store, "A", { ...open, phase: "settled" });
  persistCounterAttempt(store, "A", null);
  expect(restoreCounterAttempt(store, "A")).toBeNull();
});

it("存储损坏、拒写、静默丢写或错工作室时不得把记录当成空单", () => {
  const store = memory();
  expect(() => persistCounterAttempt({ ...store, setItem() {} }, "A", first)).toThrow();
  expect(() => persistCounterAttempt({ ...store, setItem() { throw Error("quota"); } }, "A", first)).toThrow();
  expect(() => persistCounterAttempt(store, "B", first)).toThrow();
  store.setItem("tablet-counter-attempt:A", "{");
  expect(() => restoreCounterAttempt(store, "A")).toThrow();
  expect(() => persistCounterAttempt(store, "A", first)).toThrow();
});

it("兼容旧键，不误删另一工作室的待核对订单", () => {
  const store = memory();
  store.setItem("tablet-counter-attempt", JSON.stringify(first));
  persistCounterAttempt(store, "B", { ...first, draft: { ...draft, studioId: "B" } });
  expect(restoreCounterAttempt(store, "A")?.clientKey).toBe("request");
  persistCounterAttempt(store, "A", first);
  expect(store.getItem("tablet-counter-attempt")).toBeNull();
});

it("服务端确认后拒绝换单号或迟到的建单响应，已结算不得恢复成待发货", () => {
  const store = memory();
  const open: CounterAttempt = { ...first, orderId: "server", phase: "open" };
  persistCounterAttempt(store, "A", first);
  persistCounterAttempt(store, "A", open);
  for (const stale of [first, { ...open, orderId: "other" }, { ...open, phase: "failed" as const }]) {
    expect(() => persistCounterAttempt(store, "A", stale)).toThrow();
    expect(restoreCounterAttempt(store, "A")).toEqual(open);
  }
  persistCounterAttempt(store, "A", { ...open, phase: "settled" });
  expect(() => persistCounterAttempt(store, "A", open)).toThrow();
  expect(restoreCounterAttempt(store, "A")?.phase).toBe("settled");
});

it("恢复时拦截无效袋数、缺失批次及不一致的服务端身份", () => {
  const store = memory();
  for (const partial of [{ draft: { ...draft, quantityBags: 0 } }, { draft: { ...draft, finishedLotId: "" } },
    { phase: "settled" }, { phase: "open", orderId: " " }, { orderId: "unexpected" }]) {
    store.setItem("tablet-counter-attempt:A", JSON.stringify({ ...first, ...partial }));
    expect(() => restoreCounterAttempt(store, "A")).toThrow();
  }
});

import type { CounterAttempt } from "./tablet-counter";

const key = "tablet-counter-attempt";
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

// Fail closed: an unreadable request may have already reached the order service.
export function restoreCounterAttempt(store: Store, studio: string): CounterAttempt | null {
  const scoped = store.getItem(key + ":" + studio);
  const raw = scoped ?? store.getItem(key);
  if (raw === null) return null;
  const parsed = JSON.parse(raw) as CounterAttempt;
  if (scoped === null && parsed?.draft?.studioId && parsed.draft.studioId !== studio) return null;
  if (parsed?.draft?.studioId !== studio ||
      !["creating", "unconfirmed", "open", "failed", "settled"].includes(parsed.phase) ||
      ![parsed.clientKey, parsed.reserveKey, parsed.shipKey, parsed.draft.body].every(s => typeof s === "string" && s.length > 0) ||
      !Number.isSafeInteger(parsed.draft.quantityBags) || parsed.draft.quantityBags <= 0 ||
      !parsed.draft.finishedLotId?.trim() ||
      (["open", "settled"].includes(parsed.phase)
        ? typeof parsed.orderId !== "string" || !parsed.orderId.trim()
        : parsed.orderId !== null)) {
    throw new Error("无法核对本机结算记录");
  }
  return parsed.phase === "creating" ? { ...parsed, phase: "unconfirmed" } : parsed;
}

export function persistCounterAttempt(store: Store, studio: string, next: CounterAttempt | null) {
  const previous = restoreCounterAttempt(store, studio);
  if (next && next.draft?.studioId !== studio) throw new Error("工作室不匹配");
  // A delayed create response must never rebind an acknowledged order or reopen a receipt.
  if (previous?.phase === "open" &&
      (next?.orderId !== previous.orderId || !["open", "settled"].includes(next.phase))) {
    throw new Error("订单号或状态已变更，请核对原单");
  }
  if (previous?.phase === "settled" && next) {
    throw new Error("请先核对并关闭已结算订单");
  }
  if (previous && previous.phase !== "settled" && previous.phase !== "failed") {
    if (next?.clientKey !== previous.clientKey || next?.reserveKey !== previous.reserveKey ||
        next?.shipKey !== previous.shipKey || JSON.stringify(next?.draft) !== JSON.stringify(previous.draft)) {
      throw new Error("另一笔订单待核对");
    }
  }
  const scoped = key + ":" + studio;
  const legacy = store.getItem(key);
  if (next) {
    const encoded = JSON.stringify(next);
    store.setItem(scoped, encoded);
    if (store.getItem(scoped) !== encoded) throw new Error("结算记录未保存");
  }
  if (legacy && JSON.parse(legacy)?.draft?.studioId === studio) store.removeItem(key);
  if (!next) store.removeItem(scoped);
}

export type CheckoutAttempt = {
  storageKey: string;
  key: string;
  data: {
    items: Array<{ skuId: string; quantity: number }>;
    addressId: string;
    buyerNote: string;
    expectedTotalMinor: number;
  };
};

type AttemptStorage = {
  getStorageSync(key: string): unknown;
  setStorageSync(key: string, raw: string): void;
  removeStorageSync(key: string): void;
};

export function readCheckout(store: AttemptStorage, scope: string): CheckoutAttempt | null {
  const raw = store.getStorageSync(scope);
  if (raw === "" || raw == null) return null;
  if (typeof raw !== "string") throw Error("待核对订单存储异常");
  const value: CheckoutAttempt = JSON.parse(raw);
  const data = value?.data;
  if (value?.storageKey !== scope || typeof value.key !== "string" || !value.key ||
      typeof data?.addressId !== "string" || !data.addressId || typeof data.buyerNote !== "string" ||
      !Number.isSafeInteger(data.expectedTotalMinor) || data.expectedTotalMinor <= 0 ||
      !Array.isArray(data.items) || !data.items.length ||
      !data.items.every(line => typeof line?.skuId === "string" && line.skuId &&
        Number.isSafeInteger(line.quantity) && line.quantity > 0)) {
    throw Error("无法确认原订单");
  }
  return value;
}

// Check again at submit time: another checkout page may have saved a pending
// request after this page fetched its quote. Never silently replace it.
export function protectCheckout(store: AttemptStorage, scope: string, next: CheckoutAttempt) {
  if (next.storageKey !== scope) throw Error("店铺或账号已变化");
  const previous = readCheckout(store, scope);
  const encoded = JSON.stringify(next);
  if (previous && JSON.stringify(previous) !== encoded) throw Error("另有待确认订单");
  if (!previous) store.setStorageSync(scope, encoded);
  if (store.getStorageSync(scope) !== encoded) throw Error("无法保存待确认订单");
}

export function finishCheckout(store: AttemptStorage, attempt: CheckoutAttempt) {
  if (store.getStorageSync(attempt.storageKey) !== JSON.stringify(attempt)) return false;
  store.removeStorageSync(attempt.storageKey);
  return true;
}

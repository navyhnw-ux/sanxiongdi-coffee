import { describe, expect, it } from "vitest";
import { applyAddressCreate, applyAddressDelete, type StoredAddress } from "./address-book";
import { allocateFifo, deductShipment, releaseReserved, reserveOnLots, type LotStock } from "./retail-stock";
import { rejectUnconfiguredWechatPayNotification, wechatPayHook } from "./wechat-pay";

const older: LotStock = {
  id: "lot-old",
  releasedBags: 1,
  reservedBags: 0,
  onHandBags: 1,
  pendingBags: 0,
  rejectedBags: 0,
  quarantinedBags: 0,
  createdAt: "2026-12-01T00:00:00.000Z",
};

const newer: LotStock = {
  ...older,
  id: "lot-new",
  releasedBags: 2,
  onHandBags: 2,
  createdAt: "2026-12-02T00:00:00.000Z",
};

function address(id: string, createdAt: string, isDefault: boolean): StoredAddress {
  return {
    id,
    createdAt,
    name: "陈一",
    phone: "13800138000",
    province: "上海市",
    city: "上海市",
    district: "徐汇区",
    detail: `${id}号`,
    isDefault,
  };
}

describe("retail stock and address invariants", () => {
  it("allocates FIFO and refuses a shortfall without a partial plan", () => {
    const allocated = allocateFifo([newer, older], 2);
    expect(allocated.ok).toBe(true);
    if (!allocated.ok) return;
    expect(allocated.value.map((item) => item.lotId)).toEqual(["lot-old", "lot-new"]);
    const reserved = reserveOnLots([older, newer], allocated.value);
    expect(reserved.ok).toBe(true);
    if (!reserved.ok) return;
    expect(reserved.value.find((lot) => lot.id === "lot-old")?.reservedBags).toBe(1);
    expect(reserved.value.find((lot) => lot.id === "lot-new")?.reservedBags).toBe(1);

    const shortfall = allocateFifo([older], 2);
    expect(shortfall.ok).toBe(false);
  });

  it("ships only this reservation and keeps the lot partition", () => {
    const reserved = { ...newer, reservedBags: 2 };
    const shipped = deductShipment(reserved, 1);
    expect(shipped.ok).toBe(true);
    if (!shipped.ok) return;
    expect(shipped.value).toMatchObject({
      onHandBags: 1,
      releasedBags: 1,
      reservedBags: 1,
      pendingBags: 0,
    });
    const released = releaseReserved(shipped.value, 1);
    expect(released.ok).toBe(true);
    if (!released.ok) return;
    expect(released.value.reservedBags).toBe(0);
    expect(released.value.onHandBags).toBe(1);
  });

  it("keeps exactly one default address", () => {
    const first = applyAddressCreate([], address("a", "2026-12-01T00:00:00.000Z", true));
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = applyAddressCreate(first.value, address("b", "2026-12-02T00:00:00.000Z", true));
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.filter((item) => item.isDefault).map((item) => item.id)).toEqual(["b"]);
    const removed = applyAddressDelete(second.value, "b");
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(removed.value.filter((item) => item.isDefault).map((item) => item.id)).toEqual(["a"]);
  });

  it("does not treat WeChat Pay as paid", () => {
    expect(wechatPayHook().paymentStatus).toBe("offline_pending");
    expect(wechatPayHook().implemented).toBe(false);
    const rejected = rejectUnconfiguredWechatPayNotification();
    expect(rejected.ok).toBe(false);
    if (rejected.ok) return;
    expect(rejected.error.code).toBe("PAYMENT_NOT_CONFIGURED");
  });
});

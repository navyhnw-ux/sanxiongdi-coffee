import { describe, expect, it } from "vitest";
import {
  applyFinishedReturnPending,
  applyFinishedReturnQc,
  deriveFinishedLotQualityStatus,
  emptyFinishedLotLayers,
} from "./finished-lot-quality";

describe("finished lot quality layers (P0-5)", () => {
  it("return pending does not wipe existing released bags", () => {
    const current = {
      ...emptyFinishedLotLayers(),
      onHandBags: 10,
      releasedBags: 10,
      reservedBags: 0,
    };
    const next = applyFinishedReturnPending(current, 2);
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    expect(next.value.onHandBags).toBe(12);
    expect(next.value.releasedBags).toBe(10);
    expect(next.value.pendingBags).toBe(2);
    expect(deriveFinishedLotQualityStatus(next.value)).toBe("pending");
  });

  it("qc release only moves returned pending bags", () => {
    const seeded = applyFinishedReturnPending(
      {
        ...emptyFinishedLotLayers(),
        onHandBags: 10,
        releasedBags: 10,
      },
      2,
    );
    expect(seeded.ok).toBe(true);
    if (!seeded.ok) return;
    const released = applyFinishedReturnQc(seeded.value, 2, "released");
    expect(released.ok).toBe(true);
    if (!released.ok) return;
    expect(released.value.releasedBags).toBe(12);
    expect(released.value.pendingBags).toBe(0);
    expect(deriveFinishedLotQualityStatus(released.value)).toBe("released");
  });

  it("qc reject does not flip remaining released stock", () => {
    const seeded = applyFinishedReturnPending(
      {
        ...emptyFinishedLotLayers(),
        onHandBags: 10,
        releasedBags: 10,
      },
      2,
    );
    expect(seeded.ok).toBe(true);
    if (!seeded.ok) return;
    const rejected = applyFinishedReturnQc(seeded.value, 2, "rejected");
    expect(rejected.ok).toBe(true);
    if (!rejected.ok) return;
    expect(rejected.value.releasedBags).toBe(10);
    expect(rejected.value.rejectedBags).toBe(2);
    expect(rejected.value.pendingBags).toBe(0);
  });
});

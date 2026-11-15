import { describe, expect, it } from "vitest";
import {
  INVENTORY_POSTING_ALGORITHM_VERSION,
  applyBalanceMutation,
  emptyBalanceProjection,
} from "./inventory-posting";

describe("applyBalanceMutation", () => {
  it("receipt increases on_hand and quality layer in grams", () => {
    const result = applyBalanceMutation(emptyBalanceProjection(), {
      kind: "receipt",
      quantityGrams: 10000,
      qualityStatus: "pending",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.onHandGrams).toBe(10000);
      expect(result.value.pendingQty).toBe(10000);
      expect(result.value.releasedQty).toBe(0);
      expect(result.value.algorithmVersion).toBe(
        INVENTORY_POSTING_ALGORITHM_VERSION,
      );
    }
  });

  it("quality release moves pending to released without changing on_hand", () => {
    const received = applyBalanceMutation(emptyBalanceProjection(), {
      kind: "receipt",
      quantityGrams: 5000,
      qualityStatus: "pending",
    });
    expect(received.ok).toBe(true);
    if (!received.ok) return;
    const released = applyBalanceMutation(received.value, {
      kind: "quality_release",
      quantityGrams: 2000,
    });
    expect(released.ok).toBe(true);
    if (released.ok) {
      expect(released.value.onHandGrams).toBe(5000);
      expect(released.value.pendingQty).toBe(3000);
      expect(released.value.releasedQty).toBe(2000);
    }
  });

  it("reserve reduces available but not on_hand", () => {
    let state = emptyBalanceProjection();
    state = {
      ...state,
      onHandGrams: 10000,
      releasedQty: 10000,
    };
    const reserved = applyBalanceMutation(state, {
      kind: "reserve",
      quantityGrams: 1500,
    });
    expect(reserved.ok).toBe(true);
    if (reserved.ok) {
      expect(reserved.value.onHandGrams).toBe(10000);
      expect(reserved.value.reservedQty).toBe(1500);
    }
  });

  it("cannot reserve more than available released", () => {
    const state = {
      ...emptyBalanceProjection(),
      onHandGrams: 1000,
      releasedQty: 1000,
      reservedQty: 800,
    };
    const result = applyBalanceMutation(state, {
      kind: "reserve",
      quantityGrams: 300,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INSUFFICIENT_STOCK");
  });

  it("issue_out consumes available released without touching reserved", () => {
    const state = {
      ...emptyBalanceProjection(),
      onHandGrams: 10000,
      releasedQty: 10000,
      reservedQty: 1500,
    };
    const issued = applyBalanceMutation(state, {
      kind: "issue_out",
      quantityGrams: 5000,
    });
    expect(issued.ok).toBe(true);
    if (issued.ok) {
      expect(issued.value.onHandGrams).toBe(5000);
      expect(issued.value.releasedQty).toBe(5000);
      expect(issued.value.reservedQty).toBe(1500);
    }
  });

  it("issue_out cannot take reserved portion", () => {
    const state = {
      ...emptyBalanceProjection(),
      onHandGrams: 1000,
      releasedQty: 1000,
      reservedQty: 800,
    };
    const result = applyBalanceMutation(state, {
      kind: "issue_out",
      quantityGrams: 300,
    });
    expect(result.ok).toBe(false);
  });

  it("return_in restores on_hand and released", () => {
    const state = {
      ...emptyBalanceProjection(),
      onHandGrams: 5000,
      releasedQty: 5000,
    };
    const returned = applyBalanceMutation(state, {
      kind: "return_in",
      quantityGrams: 200,
    });
    expect(returned.ok).toBe(true);
    if (returned.ok) {
      expect(returned.value.onHandGrams).toBe(5200);
      expect(returned.value.releasedQty).toBe(5200);
    }
  });
});

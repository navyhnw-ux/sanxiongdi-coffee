import { describe, expect, it } from "vitest";
import {
  assertOrderAllowsReservation,
  assertStocktakePostable,
  calculateStocktakeVariance,
  nextOrderStatusAfterShipment,
  validateFinishedGoodsReservation,
  validatePartialShipment,
} from "./order";

describe("order domain", () => {
  it("blocks reservation before confirm", () => {
    expect(assertOrderAllowsReservation("draft").ok).toBe(false);
    expect(assertOrderAllowsReservation("confirmed").ok).toBe(true);
  });

  it("validates partial shipment caps", () => {
    expect(
      validatePartialShipment({
        orderQtyBags: 10,
        alreadyShippedBags: 4,
        shipNowBags: 6,
        reservedRemainingBags: 6,
      }).ok,
    ).toBe(true);
    expect(
      validatePartialShipment({
        orderQtyBags: 10,
        alreadyShippedBags: 4,
        shipNowBags: 7,
        reservedRemainingBags: 10,
      }).ok,
    ).toBe(false);
    expect(
      validatePartialShipment({
        orderQtyBags: 10,
        alreadyShippedBags: 4,
        shipNowBags: 3,
        reservedRemainingBags: 2,
      }).ok,
    ).toBe(false);
  });

  it("derives order status from shipped total", () => {
    expect(
      nextOrderStatusAfterShipment({ orderQtyBags: 10, shippedTotalBags: 3 }),
    ).toBe("partially_shipped");
    expect(
      nextOrderStatusAfterShipment({ orderQtyBags: 10, shippedTotalBags: 10 }),
    ).toBe("completed");
  });

  it("requires released finished goods for reservation", () => {
    expect(
      validateFinishedGoodsReservation({
        requestedBags: 2,
        onHandBags: 5,
        reservedBags: 1,
        qualityStatus: "pending",
      }).ok,
    ).toBe(false);
    expect(
      validateFinishedGoodsReservation({
        requestedBags: 2,
        onHandBags: 5,
        reservedBags: 1,
        qualityStatus: "released",
      }).ok,
    ).toBe(true);
  });

  it("requires reason when stocktake has variance", () => {
    expect(calculateStocktakeVariance({ systemQty: 10, countedQty: 8 }).ok).toBe(
      true,
    );
    expect(
      assertStocktakePostable({
        status: "draft",
        lines: [{ variance: -2, reason: null }],
      }).ok,
    ).toBe(false);
    expect(
      assertStocktakePostable({
        status: "draft",
        lines: [{ variance: -2, reason: "破损" }],
      }).ok,
    ).toBe(true);
  });
});

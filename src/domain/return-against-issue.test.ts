import { describe, expect, it } from "vitest";
import { validateReturnAgainstIssueDocument } from "./return-against-issue";

describe("return against issue document (P1-2)", () => {
  it("caps cumulative return by issue qty", () => {
    const over = validateReturnAgainstIssueDocument({
      issueQuantityGrams: 1000,
      alreadyReturnedGrams: 800,
      returnGrams: 300,
      issueLotId: "lot-a",
      issueLocationId: "loc-a",
      returnLotId: "lot-a",
      returnLocationId: "loc-a",
    });
    expect(over.ok).toBe(false);
  });

  it("rejects mismatched lot or location", () => {
    const badLot = validateReturnAgainstIssueDocument({
      issueQuantityGrams: 1000,
      alreadyReturnedGrams: 0,
      returnGrams: 100,
      issueLotId: "lot-a",
      issueLocationId: "loc-a",
      returnLotId: "lot-b",
      returnLocationId: "loc-a",
    });
    expect(badLot.ok).toBe(false);
  });

  it("allows remaining return", () => {
    const okResult = validateReturnAgainstIssueDocument({
      issueQuantityGrams: 1000,
      alreadyReturnedGrams: 200,
      returnGrams: 300,
      issueLotId: "lot-a",
      issueLocationId: "loc-a",
      returnLotId: "lot-a",
      returnLocationId: "loc-a",
    });
    expect(okResult.ok).toBe(true);
    if (okResult.ok) expect(okResult.value.remainingAfter).toBe(500);
  });
});

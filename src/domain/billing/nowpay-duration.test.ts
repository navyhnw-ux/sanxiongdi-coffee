import { describe, expect, it } from "vitest";
import { interpretVerifiedNowpayDuration as interpret } from "./nowpay-duration";

const start = Date.parse("2026-12-18T00:00:00+08:00");
const end = Date.parse("2027-01-18T00:00:00+08:00");
const active = {
  code: "10000", decision: "ALLOW", capability_status: "ENABLED",
  valid_from: "2026-12-18 00:00:00", valid_until: "2027-01-18 00:00:00",
};

describe("NowPay duration membership decision (verified responses only)", () => {
  it("interprets Shanghai calendar timestamps and exclusive expiration", () => {
    expect(interpret(active, start)).toEqual({
      kind: "active", startsAt: "2026-12-17T16:00:00.000Z", endsAt: "2027-01-17T16:00:00.000Z",
    });
    expect(interpret(active, start - 1)).toEqual({ kind: "denied" });
    expect(interpret(active, end - 1).kind).toBe("active");
    expect(interpret(active, end)).toEqual({ kind: "denied" });
  });
  it("does not conflate delisting with revocation", () => {
    expect(interpret({ ...active, capability_status: "DISABLED" }, start).kind).toBe("active");
  });
  it("requires a valid duration and successful business decision", () => {
    for (const value of [null, [], { ...active, code: "20000" }, { ...active, decision: "UNKNOWN" },
      { ...active, valid_until: undefined }, { ...active, valid_from: "2026-02-30 00:00:00" },
      { ...active, valid_until: "2026-12-17 00:00:00" }, { ...active, valid_until: "2027-01-18T00:00:00Z" }]) {
      expect(interpret(value, start).kind).toBe("unavailable");
    }
  });
  it("does not unlock on payment return or an available offer alone", () => {
    expect(interpret({ code: "10000", decision: "PURCHASE_REQUIRED", capability_status: "ENABLED" }, start).kind).toBe("purchase_required");
    expect(interpret({ code: "10000", decision: "PURCHASE_REQUIRED", capability_status: "DISABLED" }, start).kind).toBe("denied");
    expect(interpret({ code: "10000", decision: "DENY" }, start).kind).toBe("denied");
    expect(interpret({ paid: true }, start).kind).toBe("unavailable");
  });
});

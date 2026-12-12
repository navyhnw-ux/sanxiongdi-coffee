import { describe, expect, it } from "vitest";
import { qaBffAccess } from "./qa-entry";

const gatewayKey = "a".repeat(64);
const entryKey = "b".repeat(64);
const isolated = { MP_QA_PUBLIC_READ_KEY: gatewayKey, MP_QA_ENTRY_KEY: entryKey };

describe("QA BFF entry gate", () => {
  it("preserves existing public behavior when QA is not configured", () => {
    expect(qaBffAccess({}, null)).toBe("allowed");
  });

  it("fails closed on incomplete, invalid, or reused credentials", () => {
    expect(qaBffAccess({ MP_QA_PUBLIC_READ_KEY: gatewayKey }, entryKey)).toBe("unavailable");
    expect(qaBffAccess({ MP_QA_ENTRY_KEY: entryKey }, entryKey)).toBe("unavailable");
    expect(qaBffAccess({ ...isolated, MP_QA_ENTRY_KEY: gatewayKey }, gatewayKey)).toBe("unavailable");
    expect(qaBffAccess({ ...isolated, MP_QA_ENTRY_KEY: "" }, entryKey)).toBe("unavailable");
  });

  it("rejects anonymous, wrong and internal gateway credentials", () => {
    expect(qaBffAccess(isolated, null)).toBe("required");
    expect(qaBffAccess(isolated, "c".repeat(64))).toBe("required");
    expect(qaBffAccess(isolated, gatewayKey)).toBe("required");
    expect(qaBffAccess(isolated, entryKey)).toBe("allowed");
  });
});

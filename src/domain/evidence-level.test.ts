import { describe, expect, it } from "vitest";
import { assignEvidenceLevel } from "./evidence-level";

describe("evidence level", () => {
  it("never claims probability and stays conservative without peers", () => {
    const r = assignEvidenceLevel({
      formalTechnicalPeerCount: 0,
      sensoryPeerCount: 0,
      hasBlockingDataQuality: false,
      unverifiedL3GatePasses: false,
    });
    expect(r.isProbability).toBe(false);
    expect(r.level).toBe("insufficient");
  });

  it("stays observational when unverified L3 gate fails", () => {
    const r = assignEvidenceLevel({
      formalTechnicalPeerCount: 3,
      sensoryPeerCount: 1,
      hasBlockingDataQuality: false,
      unverifiedL3GatePasses: false,
    });
    expect(r.level).toBe("observational");
  });
});

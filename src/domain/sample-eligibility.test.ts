import { describe, expect, it } from "vitest";
import {
  dedupeSampleEntities,
  evaluateSampleEligibility,
  isFormalTechnicalCandidate,
  sampleEntityKey,
  SAMPLE_ELIGIBILITY_RULE_VERSION,
} from "./sample-eligibility";

const base = {
  batchId: "b1",
  status: "completed",
  isDemo: false,
  hasCurve: true,
  qualityLabel: "good",
  machineId: "m1",
  hasChargeAndDrop: true,
  cuppingSessionCount: 2,
};

describe("sample eligibility", () => {
  it("excludes demo and unfinished from formal technical set", () => {
    expect(
      isFormalTechnicalCandidate({ ...base, isDemo: true }),
    ).toBe(false);
    expect(
      isFormalTechnicalCandidate({ ...base, status: "roasting" }),
    ).toBe(false);
    expect(isFormalTechnicalCandidate(base)).toBe(true);
  });

  it("allows technical without cupping but blocks sensory", () => {
    const noCup = { ...base, cuppingSessionCount: 0 };
    expect(
      evaluateSampleEligibility(noCup, "technical_comparison").eligible,
    ).toBe(true);
    const sensory = evaluateSampleEligibility(noCup, "sensory_association");
    expect(sensory.eligible).toBe(false);
    expect(sensory.reasons.some((r) => r.includes("杯测"))).toBe(true);
  });

  it("rule_validation stays conservative without repeats/review", () => {
    const r = evaluateSampleEligibility(
      {
        ...base,
        hasExperimentRecord: true,
        hasControlDesign: true,
        hasHumanReviewForRule: false,
        independentRepeatCount: 1,
      },
      "rule_validation",
    );
    expect(r.eligible).toBe(false);
    expect(r.ruleVersion).toBe(SAMPLE_ELIGIBILITY_RULE_VERSION);
  });

  it("dedupes by entity and excludes subject; length is not independence proof", () => {
    const list = dedupeSampleEntities("self", [
      {
        batchId: "self",
        batchCode: "RB-1",
        machineId: "m1",
      },
      {
        batchId: "a",
        batchCode: "RB-1",
        machineId: "m1",
      },
      {
        batchId: "a-reimport",
        batchCode: "RB-1",
        machineId: "m1",
      },
      {
        batchId: "b",
        batchCode: "RB-2",
        machineId: "m1",
      },
    ]);
    expect(list.map((x) => x.batchId)).toEqual(["a", "b"]);
    expect(sampleEntityKey(list[0]!)).toBe("batch:m1:rb-1");
  });
});

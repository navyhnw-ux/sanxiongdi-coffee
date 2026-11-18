import { describe, expect, it } from "vitest";
import {
  buildRecommendations,
  diagnoseSuggestionDataQuality,
  evaluateSampleGate,
  rankSimilarBatches,
  scoreBatchSimilarity,
  SUGGESTION_DISCLAIMER,
  SUGGESTION_RULE_VERSION,
  type BatchFingerprint,
} from "./suggestion";

function fp(partial: Partial<BatchFingerprint> & Pick<BatchFingerprint, "batchId" | "batchCode">): BatchFingerprint {
  return {
    status: "completed",
    analysisEntityKey: null,
    machineId: "m1",
    plannedInputGrams: 5000,
    actualInputGrams: 5000,
    greenLotIds: ["lot-a"],
    hasCurve: true,
    qualityLabel: "good",
    qualityNotes: [],
    phaseMetrics: {
      totalSeconds: 600,
      dryingSeconds: 240,
      maillardSeconds: 210,
      developmentSeconds: 150,
      dryingRatioPercent: 40,
      maillardRatioPercent: 35,
      developmentRatioPercent: 25,
      dtrPercent: 25,
      algorithmVersion: "phase-metrics-v1",
    },
    eventTypes: ["charge", "yellow", "fcs", "drop"],
    confirmedFcs: true,
    hasGasOrAirflowEvents: false,
    cuppingSessionCount: 1,
    cuppingScorerCount: 1,
    meanCuppingTotal: 82,
    isDemo: false,
    ...partial,
  };
}

describe("suggestion domain", () => {
  it("rejects cross-machine similarity (no numeric migration)", () => {
    const subject = fp({ batchId: "s", batchCode: "S", machineId: "m1" });
    const other = fp({ batchId: "c", batchCode: "C", machineId: "m2" });
    const match = scoreBatchSimilarity(subject, other);
    expect(match.score).toBe(0);
    expect(match.comparability).toBe("low");
    expect(match.reasons.some((r) => r.includes("不同机器"))).toBe(true);
  });

  it("ranks same-machine batches with shared lot higher", () => {
    const subject = fp({ batchId: "s", batchCode: "S" });
    const sameLot = fp({ batchId: "a", batchCode: "A", greenLotIds: ["lot-a"] });
    const otherLot = fp({
      batchId: "b",
      batchCode: "B",
      greenLotIds: ["lot-b"],
      plannedInputGrams: 8000,
      actualInputGrams: 8000,
    });
    const ranked = rankSimilarBatches(subject, [sameLot, otherLot]);
    expect(ranked[0]?.batchId).toBe("a");
    expect(ranked[0]!.score).toBeGreaterThan(ranked[1]?.score ?? 0);
  });

  it("emits L0 when curve missing or quality poor", () => {
    const noCurve = diagnoseSuggestionDataQuality(
      fp({ batchId: "s", batchCode: "S", hasCurve: false, qualityLabel: null }),
    );
    expect(noCurve.blocking).toBe(true);
    expect(noCurve.recommendations[0]?.level).toBe("L0");

    const poor = diagnoseSuggestionDataQuality(
      fp({ batchId: "s", batchCode: "S", qualityLabel: "poor" }),
    );
    expect(poor.blocking).toBe(true);
    expect(poor.recommendations.every((r) => r.level === "L0")).toBe(true);
  });

  it("keeps suggestions as 建议/试验 and never emits L4 in v1", () => {
    const subject = fp({
      batchId: "s",
      batchCode: "S",
      phaseMetrics: {
        totalSeconds: 600,
        dryingSeconds: 200,
        maillardSeconds: 200,
        developmentSeconds: 200,
        dryingRatioPercent: 33.3,
        maillardRatioPercent: 33.3,
        developmentRatioPercent: 33.3,
        dtrPercent: 33.3,
        algorithmVersion: "phase-metrics-v1",
      },
      cuppingSessionCount: 3,
      cuppingScorerCount: 2,
      meanCuppingTotal: 80,
    });
    const peers = [1, 2, 3].map((i) =>
      fp({
        batchId: `p${i}`,
        batchCode: `P${i}`,
        cuppingSessionCount: 1,
        meanCuppingTotal: 84,
        phaseMetrics: {
          totalSeconds: 600,
          dryingSeconds: 240,
          maillardSeconds: 210,
          developmentSeconds: 150,
          dryingRatioPercent: 40,
          maillardRatioPercent: 35,
          developmentRatioPercent: 25,
          dtrPercent: 25,
          algorithmVersion: "phase-metrics-v1",
        },
      }),
    );
    const similar = rankSimilarBatches(subject, peers);
    const gate = evaluateSampleGate(subject, similar);
    expect(gate.passesL3).toBe(true);

    const recs = buildRecommendations({ subject, similar });
    expect(recs.every((r) => r.disclaimer === SUGGESTION_DISCLAIMER)).toBe(true);
    expect(recs.every((r) => r.userConfirmationRequired)).toBe(true);
    expect(recs.every((r) => r.modelOrRuleVersion === SUGGESTION_RULE_VERSION)).toBe(
      true,
    );
    expect(recs.some((r) => r.level === "L3")).toBe(true);
    expect(recs.some((r) => r.level === "L4")).toBe(false);
    const l3 = recs.find((r) => r.level === "L3");
    expect(l3?.proposedExperiment?.changeOnePrimaryVariable).toBeTruthy();
    expect(l3?.risks.some((x) => x.includes("不自动写入"))).toBe(true);
  });

  it("does not emit L3 below sample gate", () => {
    const subject = fp({ batchId: "s", batchCode: "S" });
    const one = fp({ batchId: "a", batchCode: "A" });
    const similar = rankSimilarBatches(subject, [one]);
    const recs = buildRecommendations({ subject, similar });
    expect(recs.some((r) => r.level === "L3")).toBe(false);
    expect(
      recs.some(
        (r) =>
          r.level === "L2" && r.title.includes("样本未达可验证实验门槛"),
      ),
    ).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import {
  ANALYSIS_SNAPSHOT_SCHEMA_VERSION,
  buildAnalysisInputSnapshot,
  isAnalysisSnapshotStale,
} from "./analysis-snapshot";
import { SAMPLE_ELIGIBILITY_RULE_VERSION } from "./sample-eligibility";

describe("analysis snapshot", () => {
  it("marks stale when eligibility rules or curve identity change", () => {
    const snap = buildAnalysisInputSnapshot({
      roastBatchId: "b1",
      purpose: "technical_comparison",
      curve: {
        roastBatchId: "b1",
        curveRunId: "run-1",
        sourceFileName: "a.csv",
        sourceFileSha256: "abc",
        sampleCount: 10,
        qualityLabel: "good",
        algorithmVersions: {},
      },
      events: [
        { type: "charge", tSeconds: 0, temperatureC: 200, source: "manual" },
        { type: "drop", tSeconds: 600, temperatureC: 210, source: "manual" },
      ],
      historyCandidates: [],
      subjectEligibility: {
        batchId: "b1",
        purpose: "technical_comparison",
        eligible: true,
        reasons: [],
        limitedUseNotes: [],
        ruleVersion: SAMPLE_ELIGIBILITY_RULE_VERSION,
        evaluatedAt: "2026-01-01T00:00:00.000Z",
      },
      ruleVersions: {
        sampleEligibility: SAMPLE_ELIGIBILITY_RULE_VERSION,
        suggestion: "suggestion-rules-v1-experimental",
      },
      capturedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(snap.schemaVersion).toBe(ANALYSIS_SNAPSHOT_SCHEMA_VERSION);

    const same = isAnalysisSnapshotStale(snap, {
      sampleEligibilityRuleVersion: SAMPLE_ELIGIBILITY_RULE_VERSION,
      suggestionRuleVersion: "suggestion-rules-v1-experimental",
      curveRunId: "run-1",
      sourceFileSha256: "abc",
    });
    expect(same.stale).toBe(false);

    const changed = isAnalysisSnapshotStale(snap, {
      sampleEligibilityRuleVersion: SAMPLE_ELIGIBILITY_RULE_VERSION,
      curveRunId: "run-2",
      sourceFileSha256: "abc",
    });
    expect(changed.stale).toBe(true);
    expect(changed.triggers).toContain("curve_changed");
  });
});

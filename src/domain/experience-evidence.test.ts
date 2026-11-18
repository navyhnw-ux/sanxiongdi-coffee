import { describe, expect, it } from "vitest";
import { evaluateExperimentVerificationEvidence } from "./experience-evidence";

describe("experiment verification evidence", () => {
  it("rejects demo cupping and batch mismatch; accepts non-demo scored on both batches", () => {
    const bad = evaluateExperimentVerificationEvidence({
      experimentId: "exp1",
      controlBatchId: "c",
      treatmentBatchId: "t",
      declaredControlCuppingId: "cup-demo",
      declaredTreatmentCuppingId: "cup-wrong-batch",
      cuppingSessions: [
        {
          sessionId: "cup-demo",
          roastBatchId: "c",
          status: "submitted",
          isDemo: true,
          totalScore: 80,
        },
        {
          sessionId: "cup-wrong-batch",
          roastBatchId: "other",
          status: "submitted",
          isDemo: false,
          totalScore: 81,
        },
      ],
      curveRuns: [],
    });
    expect(bad.hasValidLinkedCuppingEvidence).toBe(false);
    expect(bad.hasValidCurveEvidence).toBe(false);
    expect(bad.reasons.length).toBeGreaterThan(0);

    const good = evaluateExperimentVerificationEvidence({
      experimentId: "exp1",
      controlBatchId: "c",
      treatmentBatchId: "t",
      declaredControlCuppingId: "cup-c",
      declaredTreatmentCuppingId: "cup-t",
      cuppingSessions: [
        {
          sessionId: "cup-c",
          roastBatchId: "c",
          status: "submitted",
          isDemo: false,
          totalScore: 82,
        },
        {
          sessionId: "cup-t",
          roastBatchId: "t",
          status: "scored",
          isDemo: false,
          totalScore: 83,
        },
      ],
      curveRuns: [
        {
          roastBatchId: "c",
          runId: "run-c",
          fileIsDemo: false,
          sha256: "aaa",
        },
        {
          roastBatchId: "t",
          runId: "run-t",
          fileIsDemo: false,
          sha256: "bbb",
        },
      ],
    });
    expect(good.hasValidLinkedCuppingEvidence).toBe(true);
    expect(good.hasValidCurveEvidence).toBe(true);
    expect(good.controlCuppingSessionId).toBe("cup-c");
    expect(good.treatmentCuppingSessionId).toBe("cup-t");
    expect(good.controlCurveRunId).toBe("run-c");
    expect(good.treatmentCurveRunId).toBe("run-t");
  });
});

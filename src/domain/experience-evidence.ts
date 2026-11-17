/**
 * 实验→已验证知识的证据收集（确定性规则，非统计门槛发明）。
 */

export const EXPERIENCE_EVIDENCE_RULE_VERSION = "experience-evidence-v1";

export type CuppingEvidenceRow = {
  sessionId: string;
  roastBatchId: string;
  status: string;
  isDemo: boolean;
  totalScore: number | null;
};

export type CurveEvidenceRow = {
  roastBatchId: string;
  runId: string;
  fileIsDemo: boolean;
  sha256: string | null;
};

export type ExperimentEvidenceInput = {
  experimentId: string;
  controlBatchId: string;
  treatmentBatchId: string;
  /** 结果表声明的杯测 ID（须再校验归属） */
  declaredControlCuppingId: string | null;
  declaredTreatmentCuppingId: string | null;
  cuppingSessions: CuppingEvidenceRow[];
  curveRuns: CurveEvidenceRow[];
};

export type ExperimentEvidenceSnapshot = {
  ruleVersion: string;
  experimentId: string;
  controlBatchId: string;
  treatmentBatchId: string;
  controlCuppingSessionId: string | null;
  treatmentCuppingSessionId: string | null;
  controlCurveRunId: string | null;
  treatmentCurveRunId: string | null;
  evaluatedAt: string;
  reasons: string[];
  hasValidLinkedCuppingEvidence: boolean;
  hasValidCurveEvidence: boolean;
};

function isValidCupping(s: CuppingEvidenceRow, batchId: string): boolean {
  if (s.roastBatchId !== batchId) return false;
  if (s.isDemo) return false;
  if (s.status !== "scored" && s.status !== "submitted") return false;
  return true;
}

/**
 * 校验杯测：优先结果表声明的 ID；必须非 demo、有效状态、批次匹配。
 * 不编造「多少次杯测才够」的数字门槛——仅要求对照与实验各至少一条有效关联。
 */
export function evaluateExperimentVerificationEvidence(
  input: ExperimentEvidenceInput,
  evaluatedAt = new Date().toISOString(),
): ExperimentEvidenceSnapshot {
  const reasons: string[] = [];

  const byId = new Map(input.cuppingSessions.map((s) => [s.sessionId, s]));

  function pickCupping(
    batchId: string,
    declaredId: string | null,
    label: string,
  ): string | null {
    if (declaredId) {
      const declared = byId.get(declaredId);
      if (!declared) {
        reasons.push(`${label}声明的杯测 ID 不存在`);
        return null;
      }
      if (!isValidCupping(declared, batchId)) {
        reasons.push(
          `${label}声明杯测无效（须非 demo、scored/submitted、且属于该批次）`,
        );
        return null;
      }
      return declared.sessionId;
    }
    const fallback = input.cuppingSessions.find((s) =>
      isValidCupping(s, batchId),
    );
    if (!fallback) {
      reasons.push(`${label}缺少有效关联杯测`);
      return null;
    }
    return fallback.sessionId;
  }

  const controlCuppingSessionId = pickCupping(
    input.controlBatchId,
    input.declaredControlCuppingId,
    "对照",
  );
  const treatmentCuppingSessionId = pickCupping(
    input.treatmentBatchId,
    input.declaredTreatmentCuppingId,
    "实验",
  );

  function pickCurve(batchId: string, label: string): string | null {
    const run = input.curveRuns.find(
      (c) => c.roastBatchId === batchId && !c.fileIsDemo,
    );
    if (!run) {
      reasons.push(`${label}缺少非 demo 可追溯曲线分析`);
      return null;
    }
    return run.runId;
  }

  const controlCurveRunId = pickCurve(input.controlBatchId, "对照");
  const treatmentCurveRunId = pickCurve(input.treatmentBatchId, "实验");

  const hasValidLinkedCuppingEvidence = Boolean(
    controlCuppingSessionId && treatmentCuppingSessionId,
  );
  const hasValidCurveEvidence = Boolean(
    controlCurveRunId && treatmentCurveRunId,
  );

  return {
    ruleVersion: EXPERIENCE_EVIDENCE_RULE_VERSION,
    experimentId: input.experimentId,
    controlBatchId: input.controlBatchId,
    treatmentBatchId: input.treatmentBatchId,
    controlCuppingSessionId,
    treatmentCuppingSessionId,
    controlCurveRunId,
    treatmentCurveRunId,
    evaluatedAt,
    reasons,
    hasValidLinkedCuppingEvidence,
    hasValidCurveEvidence,
  };
}

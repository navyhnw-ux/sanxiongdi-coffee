/**
 * V1.2 分析追溯快照：原始与派生分离；确定性可复算 vs AI 非确定性区分。
 * 纯类型 + 构造/失效判定，不写库。
 */

import type { SampleEligibility, SamplePurpose } from "./sample-eligibility";

export const ANALYSIS_SNAPSHOT_SCHEMA_VERSION = "analysis-snapshot-v1";

export type CurveInputSnapshot = {
  roastBatchId: string;
  curveRunId: string | null;
  sourceFileName: string | null;
  sourceFileSha256: string | null;
  sampleCount: number;
  qualityLabel: string | null;
  algorithmVersions: {
    curveValidation?: string;
    ror?: string;
    phaseMetrics?: string;
    eventDetection?: string;
  };
};

export type EventSnapshotItem = {
  type: string;
  tSeconds: number;
  temperatureC: number | null;
  source: "manual" | "imported" | "algorithm_suggested";
};

export type AnalysisInputSnapshot = {
  schemaVersion: string;
  roastBatchId: string;
  capturedAt: string;
  purpose: SamplePurpose;
  curve: CurveInputSnapshot;
  events: EventSnapshotItem[];
  /** 实际参与对比的历史候选（去重后），含当时资格 */
  historyCandidates: Array<{
    batchId: string;
    entityKey: string;
    eligibility: SampleEligibility;
  }>;
  subjectEligibility: SampleEligibility;
  ruleVersions: {
    suggestion?: string;
    sampleEligibility: string;
  };
};

export type SnapshotInvalidationTrigger =
  | "curve_changed"
  | "parse_changed"
  | "events_revised"
  | "quality_algorithm_upgraded"
  | "cupping_changed"
  | "batch_status_changed"
  | "demo_flag_changed"
  | "eligibility_rules_upgraded";

/**
 * 旧快照是否因规则/输入版本变化而需重评（不改写旧记录，仅提示失效）。
 */
export function isAnalysisSnapshotStale(
  snapshot: AnalysisInputSnapshot,
  current: {
    sampleEligibilityRuleVersion: string;
    suggestionRuleVersion?: string;
    curveRunId: string | null;
    sourceFileSha256: string | null;
  },
): { stale: boolean; triggers: SnapshotInvalidationTrigger[] } {
  const triggers: SnapshotInvalidationTrigger[] = [];
  if (
    snapshot.ruleVersions.sampleEligibility !==
    current.sampleEligibilityRuleVersion
  ) {
    triggers.push("eligibility_rules_upgraded");
  }
  if (
    current.suggestionRuleVersion &&
    snapshot.ruleVersions.suggestion &&
    snapshot.ruleVersions.suggestion !== current.suggestionRuleVersion
  ) {
    triggers.push("quality_algorithm_upgraded");
  }
  if (snapshot.curve.curveRunId !== current.curveRunId) {
    triggers.push("curve_changed");
  }
  if (snapshot.curve.sourceFileSha256 !== current.sourceFileSha256) {
    triggers.push("parse_changed");
  }
  return { stale: triggers.length > 0, triggers };
}

export function buildAnalysisInputSnapshot(input: {
  roastBatchId: string;
  purpose: SamplePurpose;
  curve: CurveInputSnapshot;
  events: EventSnapshotItem[];
  historyCandidates: AnalysisInputSnapshot["historyCandidates"];
  subjectEligibility: SampleEligibility;
  ruleVersions: AnalysisInputSnapshot["ruleVersions"];
  capturedAt?: string;
}): AnalysisInputSnapshot {
  return {
    schemaVersion: ANALYSIS_SNAPSHOT_SCHEMA_VERSION,
    roastBatchId: input.roastBatchId,
    capturedAt: input.capturedAt ?? new Date().toISOString(),
    purpose: input.purpose,
    curve: input.curve,
    events: input.events,
    historyCandidates: input.historyCandidates,
    subjectEligibility: input.subjectEligibility,
    ruleVersions: input.ruleVersions,
  };
}

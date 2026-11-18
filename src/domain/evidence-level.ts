/**
 * 证据等级：仅由有版本规则决定，不是概率，不允许模型自报。
 */

export const EVIDENCE_LEVEL_RULE_VERSION = "evidence-level-v1";

export type EvidenceLevel = "insufficient" | "observational" | "comparable" | "review_ready";

export type EvidenceLevelInput = {
  formalTechnicalPeerCount: number;
  sensoryPeerCount: number;
  hasBlockingDataQuality: boolean;
  /** 未确认门槛：宁可保守 */
  unverifiedL3GatePasses: boolean;
};

export type EvidenceLevelResult = {
  level: EvidenceLevel;
  ruleVersion: string;
  /** 明确：非概率、非模型置信度 */
  isProbability: false;
  reasons: string[];
};

export function assignEvidenceLevel(
  input: EvidenceLevelInput,
): EvidenceLevelResult {
  const reasons: string[] = [];
  if (input.hasBlockingDataQuality) {
    reasons.push("数据质量阻断：证据不足");
    return {
      level: "insufficient",
      ruleVersion: EVIDENCE_LEVEL_RULE_VERSION,
      isProbability: false,
      reasons,
    };
  }
  if (input.formalTechnicalPeerCount <= 0) {
    reasons.push("无正式技术对比样本");
    return {
      level: "insufficient",
      ruleVersion: EVIDENCE_LEVEL_RULE_VERSION,
      isProbability: false,
      reasons,
    };
  }
  if (!input.unverifiedL3GatePasses) {
    reasons.push(
      "未达可验证实验门槛（试验性门槛，非行业标准）：保持观察级",
    );
    return {
      level: "observational",
      ruleVersion: EVIDENCE_LEVEL_RULE_VERSION,
      isProbability: false,
      reasons,
    };
  }
  if (input.sensoryPeerCount <= 0) {
    reasons.push("有技术对比但缺少感官关联样本");
    return {
      level: "comparable",
      ruleVersion: EVIDENCE_LEVEL_RULE_VERSION,
      isProbability: false,
      reasons,
    };
  }
  reasons.push("技术+感官样本达试验门槛：仅进入人工审核就绪，非自动结论");
  return {
    level: "review_ready",
    ruleVersion: EVIDENCE_LEVEL_RULE_VERSION,
    isProbability: false,
    reasons,
  };
}

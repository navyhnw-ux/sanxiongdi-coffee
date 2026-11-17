/**
 * V1.2 历史样本分用途动态资格（确定性规则，非 AI）。
 * 资格可缓存，但须带来源版本；旧分析保留当时快照，不因现资格改写。
 */

export const SAMPLE_ELIGIBILITY_RULE_VERSION = "sample-eligibility-v1";

export type SamplePurpose =
  | "technical_comparison"
  | "sensory_association"
  | "rule_validation";

/** 批次侧最小输入：由服务层从 DB 装配，domain 不读库 */
export type SampleEligibilityInput = {
  batchId: string;
  /** 烘焙状态 */
  status: string;
  isDemo: boolean;
  /** 撤销/无效标记 */
  isInvalid?: boolean;
  hasCurve: boolean;
  /** 曲线质量：poor/probe_suspect 限制技术对比 */
  qualityLabel: string | null;
  /** 时间轴严重异常 */
  timelineInvalid?: boolean;
  machineId: string | null;
  /** 设备未知是否允许有限技术对比 */
  allowUnknownMachineForTechnical?: boolean;
  hasChargeAndDrop: boolean;
  cuppingSessionCount: number;
  cuppingTemplateId?: string | null;
  cuppingRevoked?: boolean;
  /** 规则验证额外：是否有实验记录与人工审核 */
  hasExperimentRecord?: boolean;
  hasControlDesign?: boolean;
  hasHumanReviewForRule?: boolean;
  independentRepeatCount?: number;
};

export type SampleEligibility = {
  batchId: string;
  purpose: SamplePurpose;
  eligible: boolean;
  reasons: string[];
  /** 限制用途说明（合格但受限） */
  limitedUseNotes: string[];
  ruleVersion: string;
  evaluatedAt: string;
};

const FORMAL_DONE = new Set(["completed", "awaiting_review"]);

function baseExclude(input: SampleEligibilityInput): string[] {
  const reasons: string[] = [];
  if (input.isDemo) reasons.push("演示数据不得进入正式样本集合");
  if (input.isInvalid) reasons.push("批次已标记无效/撤销");
  if (input.timelineInvalid) reasons.push("时间轴严重异常");
  if (!FORMAL_DONE.has(input.status)) {
    reasons.push(`未完成状态「${input.status}」不得进入正式历史`);
  }
  return reasons;
}

/**
 * 按用途评估资格。不把缺 ET/缺杯测一律判死：收窄用途。
 */
export function evaluateSampleEligibility(
  input: SampleEligibilityInput,
  purpose: SamplePurpose,
  evaluatedAt = new Date().toISOString(),
): SampleEligibility {
  const limitedUseNotes: string[] = [];
  const reasons = baseExclude(input);

  if (reasons.length > 0) {
    return {
      batchId: input.batchId,
      purpose,
      eligible: false,
      reasons,
      limitedUseNotes,
      ruleVersion: SAMPLE_ELIGIBILITY_RULE_VERSION,
      evaluatedAt,
    };
  }

  if (!input.hasCurve) {
    reasons.push("缺少可追溯曲线");
  } else if (
    input.qualityLabel === "poor" ||
    input.qualityLabel === "probe_suspect"
  ) {
    reasons.push(`曲线质量「${input.qualityLabel}」不满足技术对比`);
  }

  if (!input.machineId) {
    if (input.allowUnknownMachineForTechnical && purpose === "technical_comparison") {
      limitedUseNotes.push("设备未知：仅允许有限技术对比，禁止跨机数值迁移");
    } else {
      reasons.push("缺少设备信息");
    }
  }

  if (!input.hasChargeAndDrop) {
    reasons.push("缺少 Charge/Drop，阶段对比不可靠");
  }

  if (purpose === "sensory_association" || purpose === "rule_validation") {
    if (input.cuppingSessionCount <= 0) {
      reasons.push("无有效杯测：不可用于感官关联");
    }
    if (input.cuppingRevoked) {
      reasons.push("杯测已撤销");
    }
  }

  if (purpose === "rule_validation") {
    if (!input.hasExperimentRecord) {
      reasons.push("缺少实验记录");
    }
    if (!input.hasControlDesign) {
      reasons.push("缺少对照或合理比较设计");
    }
    if (!input.hasHumanReviewForRule) {
      reasons.push("缺少人工审核记录");
    }
    const repeats = input.independentRepeatCount ?? 0;
    if (repeats < 2) {
      reasons.push("独立重复不足，不能仅凭一次烘焙+一次杯测作规则验证");
    }
  }

  return {
    batchId: input.batchId,
    purpose,
    eligible: reasons.length === 0,
    reasons,
    limitedUseNotes,
    ruleVersion: SAMPLE_ELIGIBILITY_RULE_VERSION,
    evaluatedAt,
  };
}

/** 正式历史候选：技术对比用途下合格者 */
export function isFormalTechnicalCandidate(
  input: SampleEligibilityInput,
): boolean {
  return evaluateSampleEligibility(input, "technical_comparison").eligible;
}

/**
 * 实体去重键：同炉重导应收敛到同一实体，而不是把每次导入当独立样本。
 * 优先显式 entityKey；否则 machineId + batchCode（规范化）。
 */
export function sampleEntityKey(input: {
  entityKey?: string | null;
  batchId: string;
  machineId: string | null;
  batchCode: string;
  sourceFileSha256?: string | null;
}): string {
  if (input.entityKey && input.entityKey.trim()) {
    return `entity:${input.entityKey.trim()}`;
  }
  const code = input.batchCode.trim().toLowerCase();
  const machine = input.machineId ?? "unknown-machine";
  if (input.sourceFileSha256) {
    return `file:${input.sourceFileSha256}`;
  }
  return `batch:${machine}:${code || input.batchId}`;
}

/**
 * 从候选中剔除：当前批次自身、同实体重复（保留最先出现 / 调用方已排序的优先项）。
 * 去重后的条数 ≠ 独立统计样本证明；调用方不得把 length 直接当成 L3 科学门槛。
 */
export function dedupeSampleEntities<
  T extends {
    batchId: string;
    entityKey?: string | null;
    machineId: string | null;
    batchCode: string;
    sourceFileSha256?: string | null;
  },
>(subjectBatchId: string, candidates: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const c of candidates) {
    if (c.batchId === subjectBatchId) continue;
    const key = sampleEntityKey(c);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}

/**
 * 经验归档 ≠ 执行规则。任何晋升须人工审核，且不得自动改执行参数。
 */

import { err, ok, type Result } from "./result";

export const EXPERIENCE_PROMOTION_RULE_VERSION = "experience-promotion-v1";

export type ExperienceRecordStatus =
  | "draft"
  | "archived"
  | "pending_review"
  | "approved_knowledge"
  | "rejected"
  | "disputed";

export type ExperiencePromotionRequest = {
  experienceId: string;
  status: ExperienceRecordStatus;
  reviewerId: string | null;
  /** 是否试图写入配方/机台/生产任务 */
  wouldMutateExecutableParams: boolean;
  hasMultiBatchEvidence: boolean;
  hasCounterExampleCheck: boolean;
  humanApproved: boolean;
};

export type ExperiencePromotionDecision = {
  allowed: boolean;
  resultingStatus: ExperienceRecordStatus;
  ruleVersion: string;
  reasons: string[];
  /** 硬约束：永不自动改执行参数 */
  executableParamsUntouched: true;
};

/**
 * 仅允许人工将归档经验升为「知识」状态；禁止写执行参数。
 */
export function evaluateExperiencePromotion(
  req: ExperiencePromotionRequest,
): Result<ExperiencePromotionDecision> {
  const reasons: string[] = [];

  if (req.wouldMutateExecutableParams) {
    return err(
      "FORBIDDEN",
      "经验晋升不得自动更改配方、焙参、生产任务或机台控制参数",
    );
  }

  if (!req.humanApproved || !req.reviewerId) {
    reasons.push("缺少人工审核人确认");
  }
  if (!req.hasMultiBatchEvidence) {
    reasons.push("缺少多批次证据");
  }
  if (!req.hasCounterExampleCheck) {
    reasons.push("缺少反例检查");
  }
  if (req.status === "disputed") {
    reasons.push("争议状态不可晋升");
  }

  if (reasons.length > 0) {
    return ok({
      allowed: false,
      resultingStatus: req.status === "archived" ? "pending_review" : req.status,
      ruleVersion: EXPERIENCE_PROMOTION_RULE_VERSION,
      reasons,
      executableParamsUntouched: true,
    });
  }

  return ok({
    allowed: true,
    resultingStatus: "approved_knowledge",
    ruleVersion: EXPERIENCE_PROMOTION_RULE_VERSION,
    reasons: ["人工审核通过：仅晋升为知识记录，不写入执行规则引擎"],
    executableParamsUntouched: true,
  });
}

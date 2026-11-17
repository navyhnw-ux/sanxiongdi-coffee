/**
 * 经验归档 ≠ 执行规则。
 * - archived / pending_review：未经验证的观察归档（可保存）
 * - approved_knowledge：V1.2 正式验证知识，须有效关联杯测+曲线证据 + 人工审核
 * 任何晋升不得自动改执行参数；缺证据时保守保持待核验，不编统计门槛。
 */

import { err, ok, type Result } from "./result";
import type { StudioRole } from "@/lib/studio-roles";

export const EXPERIENCE_PROMOTION_RULE_VERSION = "experience-promotion-v2";

export type ExperienceRecordStatus =
  | "draft"
  | "archived"
  | "pending_review"
  | "approved_knowledge"
  | "rejected"
  | "disputed";

/** 知识语义：观察归档 vs 已验证知识 */
export type ExperienceKnowledgeKind =
  | "observational_archive"
  | "verified_knowledge";

export type ExperiencePromotionRequest = {
  experienceId: string;
  status: ExperienceRecordStatus;
  reviewerId: string | null;
  reviewerRole?: StudioRole | null;
  /** 是否试图写入配方/机台/生产任务 */
  wouldMutateExecutableParams: boolean;
  hasMultiBatchEvidence: boolean;
  hasCounterExampleCheck: boolean;
  /** 对照+实验批次均有非 demo、有效、批次匹配的杯测 */
  hasValidLinkedCuppingEvidence: boolean;
  /** 对照+实验批次均有非 demo 可追溯曲线分析 */
  hasValidCurveEvidence: boolean;
  humanApproved: boolean;
};

export type ExperiencePromotionDecision = {
  allowed: boolean;
  resultingStatus: ExperienceRecordStatus;
  knowledgeKind: ExperienceKnowledgeKind;
  ruleVersion: string;
  reasons: string[];
  /** 硬约束：永不自动改执行参数 */
  executableParamsUntouched: true;
};

export function canReviewExperiencePromotion(
  role: StudioRole | null | undefined,
): boolean {
  return role === "owner" || role === "manager";
}

/**
 * 仅允许人工将经验升为「已验证知识」；禁止写执行参数。
 * 缺有效杯测/曲线时拒绝 approved_knowledge（保守待核验）。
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
  if (!canReviewExperiencePromotion(req.reviewerRole ?? null)) {
    reasons.push("审核人角色须为 owner 或 manager");
  }
  if (req.status === "disputed") {
    reasons.push("争议状态不可晋升");
  }
  if (req.status !== "pending_review" && req.status !== "archived") {
    reasons.push(`状态「${req.status}」不可晋升为已验证知识`);
  }
  if (!req.hasMultiBatchEvidence) {
    reasons.push("缺少多批次实验关联");
  }
  if (!req.hasCounterExampleCheck) {
    reasons.push("缺少反例检查记录");
  }
  if (!req.hasValidLinkedCuppingEvidence) {
    reasons.push(
      "缺少有效关联杯测（须非 demo、已评分/已提交、且对应对照与实验批次）",
    );
  }
  if (!req.hasValidCurveEvidence) {
    reasons.push("缺少有效关联曲线（对照与实验批次均须有非 demo 可追溯分析）");
  }

  if (reasons.length > 0) {
    return ok({
      allowed: false,
      resultingStatus: "pending_review",
      knowledgeKind: "observational_archive",
      ruleVersion: EXPERIENCE_PROMOTION_RULE_VERSION,
      reasons,
      executableParamsUntouched: true,
    });
  }

  return ok({
    allowed: true,
    resultingStatus: "approved_knowledge",
    knowledgeKind: "verified_knowledge",
    ruleVersion: EXPERIENCE_PROMOTION_RULE_VERSION,
    reasons: [
      "人工审核通过且证据齐备：晋升为已验证知识记录，不写入执行规则引擎",
    ],
    executableParamsUntouched: true,
  });
}

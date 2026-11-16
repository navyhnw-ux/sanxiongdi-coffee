import type { QualityStatus } from "./types";
import { err, ok, type Result } from "./result";

/** 杯测属性键：模板可配置，默认贴近常见 SCA 维度（非官方授权模板）。 */
export type CuppingAttributeKey =
  | "fragrance"
  | "aroma"
  | "flavor"
  | "aftertaste"
  | "acidity"
  | "sweetness"
  | "body"
  | "balance"
  | "clean_cup"
  | "overall";

export type CuppingAttributeDef = {
  key: CuppingAttributeKey;
  labelZh: string;
  min: number;
  max: number;
  step: number;
};

export const DEFAULT_CUPPING_ATTRIBUTES: CuppingAttributeDef[] = [
  { key: "fragrance", labelZh: "干香", min: 0, max: 10, step: 0.25 },
  { key: "aroma", labelZh: "湿香", min: 0, max: 10, step: 0.25 },
  { key: "flavor", labelZh: "风味", min: 0, max: 10, step: 0.25 },
  { key: "aftertaste", labelZh: "余韵", min: 0, max: 10, step: 0.25 },
  { key: "acidity", labelZh: "酸质", min: 0, max: 10, step: 0.25 },
  { key: "sweetness", labelZh: "甜感", min: 0, max: 10, step: 0.25 },
  { key: "body", labelZh: "醇厚", min: 0, max: 10, step: 0.25 },
  { key: "balance", labelZh: "平衡", min: 0, max: 10, step: 0.25 },
  { key: "clean_cup", labelZh: "干净度", min: 0, max: 10, step: 0.25 },
  { key: "overall", labelZh: "整体", min: 0, max: 10, step: 0.25 },
];

export type CuppingScoreInput = {
  attributeKey: string;
  score: number;
};

export type CuppingSessionStatus = "draft" | "scored" | "submitted";

export type CuppingQualityDecision =
  | "retest"
  | "released"
  | "quarantined"
  | "rejected"
  | "keep_pending";

export const CUPPING_QUALITY_DECISION_LABEL: Record<
  CuppingQualityDecision,
  string
> = {
  keep_pending: "保持待检",
  retest: "待复测",
  released: "放行",
  quarantined: "隔离",
  rejected: "不合格",
};

export function validateCuppingScores(
  attributes: CuppingAttributeDef[],
  scores: CuppingScoreInput[],
): Result<{ total: number; byKey: Record<string, number> }> {
  if (scores.length === 0) {
    return err("INVALID_INPUT", "至少录入一项评分");
  }
  const byKey: Record<string, number> = {};
  const attrMap = new Map(attributes.map((a) => [a.key, a]));
  for (const s of scores) {
    const def = attrMap.get(s.attributeKey as CuppingAttributeKey);
    if (!def) {
      return err("INVALID_INPUT", `未知评分项：${s.attributeKey}`);
    }
    if (!Number.isFinite(s.score)) {
      return err("INVALID_INPUT", `${def.labelZh} 分值无效`);
    }
    if (s.score < def.min || s.score > def.max) {
      return err(
        "INVALID_INPUT",
        `${def.labelZh} 须在 ${def.min}–${def.max} 之间`,
      );
    }
    // 步进对齐（允许浮点误差）
    const steps = Math.round((s.score - def.min) / def.step);
    const aligned = def.min + steps * def.step;
    if (Math.abs(aligned - s.score) > 1e-6) {
      return err(
        "INVALID_INPUT",
        `${def.labelZh} 须按 ${def.step} 步进（当前 ${s.score}）`,
      );
    }
    byKey[s.attributeKey] = s.score;
  }
  const total = Object.values(byKey).reduce((a, b) => a + b, 0);
  return ok({ total, byKey });
}

/** 杯测结论 → 熟豆质量状态；keep_pending 不改状态。 */
export function qualityStatusFromDecision(
  decision: CuppingQualityDecision,
): QualityStatus | null {
  switch (decision) {
    case "keep_pending":
      return null;
    case "retest":
      return "retest";
    case "released":
      return "released";
    case "quarantined":
      return "quarantined";
    case "rejected":
      return "rejected";
    default:
      return null;
  }
}

/**
 * 是否允许将熟豆质量状态改为 next。
 * 放行（released）须杯测已完成（已提交或本次提交含有效评分）。
 */
export function canApplyRoastedQualityChange(input: {
  from: QualityStatus;
  to: QualityStatus;
  confirmInventoryQualityChange: boolean;
  /** 杯测已提交，或本次提交正在完成杯测且已有评分 */
  cuppingComplete: boolean;
}): Result<{ from: QualityStatus; to: QualityStatus }> {
  if (!input.confirmInventoryQualityChange) {
    return err(
      "QUALITY_BLOCKED",
      "更改熟豆质量状态须明确确认（confirmInventoryQualityChange）",
    );
  }
  if (input.to === "released" && !input.cuppingComplete) {
    return err(
      "QUALITY_BLOCKED",
      "杯测未完成：须先完成并提交杯测后才能放行熟豆",
    );
  }
  if (input.from === input.to) {
    return ok({ from: input.from, to: input.to });
  }
  return ok({ from: input.from, to: input.to });
}

export function averageTotalScore(totals: number[]): number | null {
  if (totals.length === 0) return null;
  const sum = totals.reduce((a, b) => a + b, 0);
  return Math.round((sum / totals.length) * 100) / 100;
}

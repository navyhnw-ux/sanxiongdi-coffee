import type { QualityTone } from "@/components/ui/status-badge";
import type {
  Comparability,
  RecommendationLevel,
} from "@/domain/suggestion";
import type { CurveValidationReport } from "@/domain/curve-validation";

/** 建议等级中文：一律标注为建议/试验语境，不写成已验证结论 */
export const RECOMMENDATION_LEVEL_LABEL: Record<RecommendationLevel, string> = {
  L0: "数据问题",
  L1: "观察",
  L2: "候选假设",
  L3: "可验证实验",
  L4: "经验规则",
};

export const RECOMMENDATION_LEVEL_BADGE: Record<RecommendationLevel, string> = {
  L0: "建议 · 数据问题",
  L1: "建议 · 观察",
  L2: "试验 · 候选假设",
  L3: "试验 · 可验证实验",
  L4: "试验 · 经验规则",
};

export function recommendationLevelTone(
  level: RecommendationLevel,
): QualityTone {
  switch (level) {
    case "L0":
      return "danger";
    case "L1":
      return "neutral";
    case "L2":
      return "warning";
    case "L3":
    case "L4":
      return "ok";
    default:
      return "neutral";
  }
}

export const COMPARABILITY_LABEL: Record<Comparability, string> = {
  high: "高可比",
  partial: "部分可比",
  low: "低可比",
};

export type SuggestionQualityLabel =
  | CurveValidationReport["qualityLabel"]
  | "events_pending"
  | "no_curve";

export const SUGGESTION_QUALITY_LABEL: Record<SuggestionQualityLabel, string> = {
  good: "良好",
  gaps: "缺口",
  probe_suspect: "探针异常",
  events_pending: "事件待确认",
  poor: "较差",
  no_curve: "无曲线",
};

export function suggestionQualityTone(
  label: SuggestionQualityLabel,
): QualityTone {
  switch (label) {
    case "good":
      return "ok";
    case "gaps":
    case "events_pending":
      return "warning";
    case "probe_suspect":
    case "poor":
    case "no_curve":
      return "danger";
    default:
      return "neutral";
  }
}

import type { CuppingQualityDecision } from "@/domain/cupping";
import type { QualityStatus } from "@/domain/types";

export const QUALITY_STATUS_LABEL: Record<QualityStatus, string> = {
  pending: "待检",
  released: "放行",
  retest: "待复测",
  quarantined: "隔离",
  rejected: "不合格",
};

export const SESSION_STATUS_LABEL: Record<string, string> = {
  draft: "草稿",
  scored: "已评分",
  submitted: "已提交",
};

export { CUPPING_QUALITY_DECISION_LABEL as QUALITY_DECISION_LABEL } from "@/domain/cupping";

export function decisionOptions(): Array<{
  value: CuppingQualityDecision;
  label: string;
}> {
  return [
    { value: "keep_pending", label: "保持待检" },
    { value: "retest", label: "待复测" },
    { value: "released", label: "放行" },
    { value: "quarantined", label: "隔离" },
    { value: "rejected", label: "不合格" },
  ];
}

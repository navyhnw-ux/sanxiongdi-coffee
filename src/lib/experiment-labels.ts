import type { ExperimentStatus } from "@/domain/experiment";
import type { QualityTone } from "@/components/ui/status-badge";

/** 与 ROAST_STATUS_LABEL 对齐：completed→已完成、cancelled→已取消；planned→已计划 */
export const EXPERIMENT_STATUS_LABEL: Record<ExperimentStatus, string> = {
  planned: "已计划",
  running: "进行中",
  completed: "已完成",
  cancelled: "已取消",
};

export function experimentStatusTone(status: ExperimentStatus): QualityTone {
  switch (status) {
    case "completed":
    case "running":
      return "ok";
    case "planned":
      return "warning";
    case "cancelled":
      return "danger";
    default:
      return "neutral";
  }
}

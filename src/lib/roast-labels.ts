import type { RoastBatchStatus } from "@/domain/roast-batch";
import type { QualityTone } from "@/components/ui/status-badge";
import type { StatusTone } from "@/components/ui/status-chip";

export const ROAST_STATUS_LABEL: Record<RoastBatchStatus, string> = {
  draft: "草稿",
  ready: "就绪",
  roasting: "烘焙中",
  awaiting_review: "待补全",
  completed: "已完成",
  cancelled: "已取消",
};

export function roastStatusTone(status: RoastBatchStatus): QualityTone {
  switch (status) {
    case "completed":
      return "ok";
    case "awaiting_review":
    case "ready":
      return "warning";
    case "cancelled":
      return "danger";
    case "roasting":
      return "warning";
    default:
      return "neutral";
  }
}

/** 列表/芯片直接用 StatusChip tone */
export function roastStatusChipTone(status: RoastBatchStatus): StatusTone {
  switch (status) {
    case "completed":
    case "roasting":
      return "pass";
    case "awaiting_review":
    case "ready":
      return "warn";
    case "cancelled":
      return "hold";
    default:
      return "idle";
  }
}

export const EVENT_LABEL: Record<string, string> = {
  charge: "入豆",
  tp: "转点",
  yellow: "转黄",
  fcs: "一爆开始",
  fce: "一爆结束",
  drop: "下豆",
};

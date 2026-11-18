import { err, ok, type Result } from "./result";
import type { QualityStatus } from "./types";

/**
 * 成品质量分层（P0-5）：
 * on_hand = pending + released + rejected + quarantined
 * available = released - reserved
 */
export type FinishedLotLayers = {
  onHandBags: number;
  pendingBags: number;
  releasedBags: number;
  rejectedBags: number;
  quarantinedBags: number;
  reservedBags: number;
};

export function emptyFinishedLotLayers(): FinishedLotLayers {
  return {
    onHandBags: 0,
    pendingBags: 0,
    releasedBags: 0,
    rejectedBags: 0,
    quarantinedBags: 0,
    reservedBags: 0,
  };
}

export function validateFinishedLotLayers(
  layers: FinishedLotLayers,
): Result<void> {
  const {
    onHandBags,
    pendingBags,
    releasedBags,
    rejectedBags,
    quarantinedBags,
    reservedBags,
  } = layers;
  const parts = [
    pendingBags,
    releasedBags,
    rejectedBags,
    quarantinedBags,
    onHandBags,
    reservedBags,
  ];
  if (parts.some((n) => !Number.isInteger(n) || n < 0)) {
    return err("INVALID_INPUT", "成品分层数量须为非负整数袋");
  }
  const sum =
    pendingBags + releasedBags + rejectedBags + quarantinedBags;
  if (sum !== onHandBags) {
    return err("INVALID_INPUT", "成品质量层合计须等于实物在库袋数", {
      onHandBags,
      sum,
    });
  }
  if (reservedBags > releasedBags) {
    return err("INSUFFICIENT_STOCK", "预留不得超过已放行袋数");
  }
  return ok(undefined);
}

/** 由分层推导展示用质量状态（不覆盖分层真相）。 */
export function deriveFinishedLotQualityStatus(
  layers: Pick<
    FinishedLotLayers,
    "pendingBags" | "releasedBags" | "rejectedBags" | "quarantinedBags"
  >,
): QualityStatus {
  if (layers.quarantinedBags > 0) return "quarantined";
  if (layers.rejectedBags > 0 && layers.releasedBags === 0 && layers.pendingBags === 0) {
    return "rejected";
  }
  if (layers.pendingBags > 0) return "pending";
  if (layers.releasedBags > 0) return "released";
  if (layers.rejectedBags > 0) return "rejected";
  return "pending";
}

/** 退货入待检：只增加 pending 层，不翻转已有 released。 */
export function applyFinishedReturnPending(
  current: FinishedLotLayers,
  quantityBags: number,
): Result<FinishedLotLayers> {
  if (!Number.isInteger(quantityBags) || quantityBags <= 0) {
    return err("INVALID_INPUT", "退货袋数须为正整数");
  }
  const next: FinishedLotLayers = {
    ...current,
    onHandBags: current.onHandBags + quantityBags,
    pendingBags: current.pendingBags + quantityBags,
  };
  const check = validateFinishedLotLayers(next);
  if (!check.ok) return check;
  return ok(next);
}

/** 退货质检：只移动本次退货袋数对应的 pending → released/rejected。 */
export function applyFinishedReturnQc(
  current: FinishedLotLayers,
  quantityBags: number,
  decision: "released" | "rejected",
): Result<FinishedLotLayers> {
  if (!Number.isInteger(quantityBags) || quantityBags <= 0) {
    return err("INVALID_INPUT", "质检袋数须为正整数");
  }
  if (current.pendingBags < quantityBags) {
    return err("INSUFFICIENT_STOCK", "待检袋数不足，无法裁决", {
      pendingBags: current.pendingBags,
      quantityBags,
    });
  }
  const next: FinishedLotLayers = {
    ...current,
    pendingBags: current.pendingBags - quantityBags,
    releasedBags:
      decision === "released"
        ? current.releasedBags + quantityBags
        : current.releasedBags,
    rejectedBags:
      decision === "rejected"
        ? current.rejectedBags + quantityBags
        : current.rejectedBags,
  };
  const check = validateFinishedLotLayers(next);
  if (!check.ok) return check;
  return ok(next);
}

/** 管理放行：pending 全部转入 released。 */
export function applyFinishedQualityReleaseAll(
  current: FinishedLotLayers,
): Result<FinishedLotLayers> {
  if (current.pendingBags <= 0) {
    return err("INVALID_INPUT", "无待检袋数可放行");
  }
  const next: FinishedLotLayers = {
    ...current,
    releasedBags: current.releasedBags + current.pendingBags,
    pendingBags: 0,
  };
  const check = validateFinishedLotLayers(next);
  if (!check.ok) return check;
  return ok(next);
}

export function finishedAvailableBags(layers: FinishedLotLayers): number {
  return Math.max(0, layers.releasedBags - layers.reservedBags);
}

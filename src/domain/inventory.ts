import { err, ok, type Result } from "./result";
import type { QualityStatus } from "./types";

/**
 * available_qty = released_qty - reserved_qty
 * 预留不得超出已放行数量；质量状态非 released 不可预留。
 */
export function calculateAvailableQty(
  releasedQty: number,
  reservedQty: number,
): Result<number> {
  if (!Number.isInteger(releasedQty) || !Number.isInteger(reservedQty)) {
    return err("INVALID_INPUT", "库存数量必须为整数克");
  }
  if (releasedQty < 0 || reservedQty < 0) {
    return err("NEGATIVE_QUANTITY", "库存数量不能为负");
  }
  if (reservedQty > releasedQty) {
    return err(
      "INSUFFICIENT_STOCK",
      "预留数量超过已放行数量",
      { releasedQty, reservedQty },
    );
  }
  return ok(releasedQty - reservedQty);
}

export function validateReservation(
  requestedQty: number,
  availableQty: number,
  qualityStatus: QualityStatus,
): Result<void> {
  if (!Number.isInteger(requestedQty) || requestedQty <= 0) {
    return err("INVALID_INPUT", "预留数量必须为正整数克");
  }
  if (qualityStatus !== "released") {
    return err(
      "QUALITY_BLOCKED",
      "仅已放行库存可预留",
      { qualityStatus },
    );
  }
  if (requestedQty > availableQty) {
    return err(
      "INSUFFICIENT_STOCK",
      "可用库存不足",
      { requestedQty, availableQty },
    );
  }
  return ok(undefined);
}

/** 质量分层合计不得超过实物在库 */
export function validateQualityLayers(balance: {
  onHandGrams: number;
  releasedQty: number;
  pendingQty: number;
  quarantinedQty: number;
  rejectedQty: number;
}): Result<void> {
  const {
    onHandGrams,
    releasedQty,
    pendingQty,
    quarantinedQty,
    rejectedQty,
  } = balance;
  const layers = [releasedQty, pendingQty, quarantinedQty, rejectedQty];
  if (
    !Number.isInteger(onHandGrams) ||
    layers.some((q) => !Number.isInteger(q) || q < 0) ||
    onHandGrams < 0
  ) {
    return err("INVALID_INPUT", "库存分层数量必须为非负整数克");
  }
  const sum = releasedQty + pendingQty + quarantinedQty + rejectedQty;
  if (sum > onHandGrams) {
    return err(
      "INVALID_INPUT",
      "质量状态数量合计不得超过实物在库",
      { onHandGrams, sum },
    );
  }
  return ok(undefined);
}

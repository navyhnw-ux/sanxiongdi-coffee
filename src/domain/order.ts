import { err, ok, type Result } from "./result";
import type { QualityStatus } from "./types";
import { validateReservation } from "./inventory";

export type OrderStatus =
  | "draft"
  | "confirmed"
  | "partially_shipped"
  | "completed"
  | "cancelled";

export type ShipmentStatus = "draft" | "posted";

export type ReturnStatus = "pending_qc" | "released" | "rejected" | "cancelled";

export type StocktakeStatus = "draft" | "posted" | "cancelled";

export function orderStatusLabel(status: OrderStatus): string {
  switch (status) {
    case "draft":
      return "草稿";
    case "confirmed":
      return "已确认";
    case "partially_shipped":
      return "部分发货";
    case "completed":
      return "已完成";
    case "cancelled":
      return "已取消";
    default:
      return status;
  }
}

export function shipmentStatusLabel(status: ShipmentStatus): string {
  switch (status) {
    case "draft":
      return "草稿";
    case "posted":
      return "已过账";
    default:
      return status;
  }
}

export function returnStatusLabel(status: ReturnStatus): string {
  switch (status) {
    case "pending_qc":
      return "待检";
    case "released":
      return "已放行";
    case "rejected":
      return "不合格";
    case "cancelled":
      return "已取消";
    default:
      return status;
  }
}

export function stocktakeStatusLabel(status: StocktakeStatus): string {
  switch (status) {
    case "draft":
      return "草稿";
    case "posted":
      return "已过账";
    case "cancelled":
      return "已取消";
    default:
      return status;
  }
}

/** 确认订单后才允许预留；取消后不可再预留/出库。 */
export function assertOrderAllowsReservation(
  status: OrderStatus,
): Result<true> {
  if (status === "draft") {
    return err("CONFLICT", "须先确认订单才可预留库存");
  }
  if (status === "cancelled") {
    return err("CONFLICT", "已取消订单不可预留");
  }
  if (status === "completed") {
    return err("CONFLICT", "已完成订单不可再预留");
  }
  return ok(true);
}

export function assertOrderAllowsShipment(status: OrderStatus): Result<true> {
  if (status === "draft") {
    return err("CONFLICT", "草稿订单不可出库");
  }
  if (status === "cancelled") {
    return err("CONFLICT", "已取消订单不可出库");
  }
  if (status === "completed") {
    return err("CONFLICT", "已完成订单不可再出库");
  }
  return ok(true);
}

/**
 * 部分出库：本次数量 + 已出库 ≤ 订购数量；且不超过该行剩余预留。
 */
export function validatePartialShipment(input: {
  orderQtyBags: number;
  alreadyShippedBags: number;
  shipNowBags: number;
  reservedRemainingBags: number;
}): Result<{ remainingAfter: number }> {
  const {
    orderQtyBags,
    alreadyShippedBags,
    shipNowBags,
    reservedRemainingBags,
  } = input;
  if (!Number.isInteger(shipNowBags) || shipNowBags <= 0) {
    return err("INVALID_INPUT", "出库袋数须为正整数");
  }
  if (alreadyShippedBags + shipNowBags > orderQtyBags) {
    return err(
      "INVALID_INPUT",
      `出库累计将超过订购数量（订购 ${orderQtyBags}，已出 ${alreadyShippedBags}，本次 ${shipNowBags}）`,
    );
  }
  if (shipNowBags > reservedRemainingBags) {
    return err(
      "INSUFFICIENT_STOCK",
      `出库超过剩余预留（剩余预留 ${reservedRemainingBags} 袋）`,
    );
  }
  return ok({
    remainingAfter: orderQtyBags - alreadyShippedBags - shipNowBags,
  });
}

export function nextOrderStatusAfterShipment(input: {
  orderQtyBags: number;
  shippedTotalBags: number;
}): OrderStatus {
  if (input.shippedTotalBags <= 0) return "confirmed";
  if (input.shippedTotalBags >= input.orderQtyBags) return "completed";
  return "partially_shipped";
}

/** 成品预留：仅 released；可用 = 在库 − 已预留。 */
export function validateFinishedGoodsReservation(input: {
  requestedBags: number;
  onHandBags: number;
  reservedBags: number;
  qualityStatus: QualityStatus;
}): Result<{ availableBags: number }> {
  const available = input.onHandBags - input.reservedBags;
  // 复用生豆预留质量规则（袋=件，按整数计）
  const check = validateReservation(
    input.requestedBags,
    available,
    input.qualityStatus,
  );
  if (!check.ok) return check;
  if (available < 0) {
    return err("INSUFFICIENT_STOCK", "预留数据异常：预留超过在库");
  }
  return ok({ availableBags: available });
}

/** 盘点差异：实盘 − 账面；不得直接覆盖余额，须过账生成调整流水。 */
export function calculateStocktakeVariance(input: {
  systemQty: number;
  countedQty: number;
}): Result<{ variance: number }> {
  if (!Number.isInteger(input.systemQty) || !Number.isInteger(input.countedQty)) {
    return err("INVALID_INPUT", "盘点数量须为整数");
  }
  if (input.countedQty < 0 || input.systemQty < 0) {
    return err("NEGATIVE_QUANTITY", "盘点数量不能为负");
  }
  return ok({ variance: input.countedQty - input.systemQty });
}

export function assertStocktakePostable(input: {
  status: StocktakeStatus;
  lines: Array<{ variance: number; reason: string | null }>;
}): Result<true> {
  if (input.status !== "draft") {
    return err("CONFLICT", "仅草稿盘点单可过账");
  }
  if (input.lines.length === 0) {
    return err("INVALID_INPUT", "盘点单至少一行");
  }
  for (const line of input.lines) {
    if (line.variance !== 0 && !line.reason?.trim()) {
      return err("INVALID_INPUT", "有差异的盘点行须填写原因");
    }
  }
  return ok(true);
}

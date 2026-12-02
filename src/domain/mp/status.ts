import type { OrderStatus } from "@/domain/order";
import type { ExternalOrderStatus } from "./types";

/**
 * 小程序对外状态。内部仍用现有 draft/confirmed/...，不新增 Web 状态机。
 * draft + channel=miniprogram → 待商家确认。
 */
export function externalOrderStatus(input: {
  status: OrderStatus;
  channel: "miniprogram";
}): ExternalOrderStatus {
  switch (input.status) {
    case "draft":
      return "待商家确认";
    case "confirmed":
      return "已确认，待发货";
    case "partially_shipped":
      return "部分发货";
    case "completed":
      return "已发货";
    case "cancelled":
      return "已取消";
    default:
      return input.status;
  }
}

export function canConsumerCancel(status: ExternalOrderStatus): boolean {
  return status === "待商家确认";
}

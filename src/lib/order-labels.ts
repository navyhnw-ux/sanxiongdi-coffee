import type { QualityTone } from "@/components/ui/status-badge";
import {
  orderStatusLabel,
  returnStatusLabel,
  shipmentStatusLabel,
  stocktakeStatusLabel,
  type OrderStatus,
  type ReturnStatus,
  type ShipmentStatus,
  type StocktakeStatus,
} from "@/domain/order";

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  draft: orderStatusLabel("draft"),
  confirmed: orderStatusLabel("confirmed"),
  partially_shipped: orderStatusLabel("partially_shipped"),
  completed: orderStatusLabel("completed"),
  cancelled: orderStatusLabel("cancelled"),
};

export const SHIPMENT_STATUS_LABEL: Record<ShipmentStatus, string> = {
  draft: shipmentStatusLabel("draft"),
  posted: shipmentStatusLabel("posted"),
};

export const RETURN_STATUS_LABEL: Record<ReturnStatus, string> = {
  pending_qc: returnStatusLabel("pending_qc"),
  released: returnStatusLabel("released"),
  rejected: returnStatusLabel("rejected"),
  cancelled: returnStatusLabel("cancelled"),
};

export const STOCKTAKE_STATUS_LABEL: Record<StocktakeStatus, string> = {
  draft: stocktakeStatusLabel("draft"),
  posted: stocktakeStatusLabel("posted"),
  cancelled: stocktakeStatusLabel("cancelled"),
};

export function orderStatusTone(status: OrderStatus): QualityTone {
  switch (status) {
    case "completed":
      return "ok";
    case "confirmed":
    case "partially_shipped":
      return "warning";
    case "cancelled":
      return "danger";
    default:
      return "neutral";
  }
}

export function shipmentStatusTone(status: ShipmentStatus): QualityTone {
  return status === "posted" ? "ok" : "warning";
}

export function returnStatusTone(status: ReturnStatus): QualityTone {
  switch (status) {
    case "released":
      return "ok";
    case "pending_qc":
      return "warning";
    case "rejected":
    case "cancelled":
      return "danger";
    default:
      return "neutral";
  }
}

export function stocktakeStatusTone(status: StocktakeStatus): QualityTone {
  switch (status) {
    case "posted":
      return "ok";
    case "draft":
      return "warning";
    case "cancelled":
      return "danger";
    default:
      return "neutral";
  }
}

import type { GreenLotListItem, InventoryBalance } from "@/domain/catalog";
import { calculateAvailableQty } from "@/domain/inventory";

export function aggregateBalances(balances: InventoryBalance[]) {
  return balances.reduce(
    (acc, b) => ({
      onHandGrams: acc.onHandGrams + b.onHandGrams,
      releasedQty: acc.releasedQty + b.releasedQty,
      pendingQty: acc.pendingQty + b.pendingQty,
      quarantinedQty: acc.quarantinedQty + b.quarantinedQty,
      rejectedQty: acc.rejectedQty + b.rejectedQty,
      reservedQty: acc.reservedQty + b.reservedQty,
    }),
    {
      onHandGrams: 0,
      releasedQty: 0,
      pendingQty: 0,
      quarantinedQty: 0,
      rejectedQty: 0,
      reservedQty: 0,
    },
  );
}

export function availableFromBalances(balances: InventoryBalance[]) {
  const agg = aggregateBalances(balances);
  const available = calculateAvailableQty(agg.releasedQty, agg.reservedQty);
  return { agg, available };
}

export function primaryQualityLabel(lot: GreenLotListItem): string {
  const { agg } = availableFromBalances(lot.balances);
  if (agg.onHandGrams === 0) return "无库存";
  if (agg.quarantinedQty > 0 && agg.quarantinedQty === agg.onHandGrams) {
    return "隔离";
  }
  if (agg.releasedQty > 0 && agg.pendingQty === 0) return "可用";
  if (agg.pendingQty > 0 && agg.releasedQty === 0) return "待检";
  if (agg.pendingQty > 0 && agg.releasedQty > 0) return "部分放行";
  return "在库";
}

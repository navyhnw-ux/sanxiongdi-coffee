import { customerHeadline, type PublicStage } from "./stages";
import { mpErr, mpOk, type MpResult } from "./types";

/** 成品批次的可售分层。可用量 = 已放行 − 已预留。 */
export type LotStock = {
  id: string;
  releasedBags: number;
  reservedBags: number;
  onHandBags: number;
  pendingBags: number;
  rejectedBags: number;
  quarantinedBags: number;
  createdAt: string;
};

export type LotAllocation = {
  lotId: string;
  quantityBags: number;
};

export function availableBags(lot: Pick<LotStock, "releasedBags" | "reservedBags">): number {
  return lot.releasedBags - lot.reservedBags;
}

export function lotPartitionHolds(lot: LotStock): boolean {
  const layers = lot.pendingBags + lot.releasedBags + lot.rejectedBags + lot.quarantinedBags;
  return layers === lot.onHandBags && lot.reservedBags <= lot.releasedBags && lot.reservedBags >= 0;
}

/**
 * 按创建时间、再按批次编号做 FIFO。
 * 数量不够时整单失败，不返回部分分配。
 */
export function allocateFifo(lots: readonly LotStock[], quantityBags: number): MpResult<LotAllocation[]> {
  if (!Number.isInteger(quantityBags) || quantityBags <= 0) {
    return mpErr("INVALID_INPUT", "预留袋数须为正整数");
  }
  const ordered = [...lots].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  let need = quantityBags;
  const allocations: LotAllocation[] = [];
  for (const lot of ordered) {
    if (!lotPartitionHolds(lot)) {
      return mpErr("CONFLICT", "成品库存分层和在库数量不一致，已停止预留");
    }
    const avail = availableBags(lot);
    if (avail <= 0) continue;
    const take = Math.min(avail, need);
    allocations.push({ lotId: lot.id, quantityBags: take });
    need -= take;
    if (need === 0) return mpOk(allocations);
  }
  return mpErr("INSUFFICIENT_STOCK", "已放行且未预留的成品不足，订单未创建");
}

export function reserveOnLots(lots: readonly LotStock[], allocations: readonly LotAllocation[]): MpResult<LotStock[]> {
  const next = lots.map((lot) => ({ ...lot }));
  for (const allocation of allocations) {
    const lot = next.find((item) => item.id === allocation.lotId);
    if (!lot) return mpErr("NOT_FOUND", "找不到要预留的成品批次");
    if (allocation.quantityBags > availableBags(lot)) {
      return mpErr("INSUFFICIENT_STOCK", "预留超过该批次可售数量");
    }
    lot.reservedBags += allocation.quantityBags;
    if (!lotPartitionHolds(lot)) {
      return mpErr("CONFLICT", "预留后库存分层不成立");
    }
  }
  return mpOk(next);
}

export function releaseReserved(lot: LotStock, quantityBags: number): MpResult<LotStock> {
  if (!Number.isInteger(quantityBags) || quantityBags < 0) {
    return mpErr("INVALID_INPUT", "释放袋数不正确");
  }
  if (quantityBags > lot.reservedBags) {
    return mpErr("CONFLICT", "释放数量超过本单预留");
  }
  const next = { ...lot, reservedBags: lot.reservedBags - quantityBags };
  if (!lotPartitionHolds(next)) return mpErr("CONFLICT", "释放后库存分层不成立");
  return mpOk(next);
}

/**
 * 发货同时减少在库、已放行和本单预留。
 * 三者同减，避免把别的订单的预留一起扣掉。
 */
export function deductShipment(lot: LotStock, quantityBags: number): MpResult<LotStock> {
  if (!Number.isInteger(quantityBags) || quantityBags <= 0) {
    return mpErr("INVALID_INPUT", "出库袋数须为正整数");
  }
  if (quantityBags > lot.reservedBags) {
    return mpErr("INSUFFICIENT_STOCK", "出库超过本单剩余预留");
  }
  if (quantityBags > lot.releasedBags || quantityBags > lot.onHandBags) {
    return mpErr("INSUFFICIENT_STOCK", "成品在库或已放行数量不足");
  }
  const next: LotStock = {
    ...lot,
    onHandBags: lot.onHandBags - quantityBags,
    releasedBags: lot.releasedBags - quantityBags,
    reservedBags: lot.reservedBags - quantityBags,
  };
  if (!lotPartitionHolds(next)) return mpErr("CONFLICT", "出库后库存分层不成立");
  return mpOk(next);
}

export function consumerHeadline(input: {
  cancelled: boolean;
  publicStage: PublicStage;
  orderedBags: number;
  shippedBags: number;
}): string {
  if (input.cancelled) return "已取消";
  if (input.shippedBags <= 0) return customerHeadline(input.publicStage, false);
  if (input.shippedBags < input.orderedBags) return "部分发货";
  return "已发货";
}

export function shipmentStatusLabel(status: string): string {
  switch (status) {
    case "draft":
      return "待发货";
    case "shipped":
      return "已发货";
    case "in_transit":
      return "运输中";
    case "delivered":
      return "已送达";
    case "exception":
      return "物流异常";
    case "cancelled":
      return "已取消";
    default:
      return "物流更新";
  }
}

import { calculateAvailableQty, validateQualityLayers } from "./inventory";
import { err, ok, type Result } from "./result";
import type { QualityStatus } from "./types";
import type { InventoryBalance } from "./catalog";

export const INVENTORY_POSTING_ALGORITHM_VERSION = "inventory-posting-v1";

export type BalanceMutation =
  | {
      kind: "receipt";
      quantityGrams: number;
      qualityStatus: QualityStatus;
    }
  | {
      kind: "reversal_out";
      quantityGrams: number;
      qualityStatus: QualityStatus;
    }
  | {
      kind: "quality_release";
      quantityGrams: number;
    }
  | {
      kind: "reserve";
      quantityGrams: number;
    }
  | {
      kind: "release_reservation";
      quantityGrams: number;
    }
  | {
      /** 生产领料：从可用（released−reserved）扣实物与已放行 */
      kind: "issue_out";
      quantityGrams: number;
    }
  | {
      /** 生产退料：退回实物到已放行 */
      kind: "return_in";
      quantityGrams: number;
    };

function qualityField(
  status: QualityStatus,
): keyof Pick<
  InventoryBalance,
  "releasedQty" | "pendingQty" | "quarantinedQty" | "rejectedQty"
> {
  switch (status) {
    case "released":
      return "releasedQty";
    case "pending":
    case "retest":
      return "pendingQty";
    case "quarantined":
      return "quarantinedQty";
    case "rejected":
      return "rejectedQty";
  }
}

/** 纯函数：根据当前余额与变更计算下一余额投影（整数克）。 */
export function applyBalanceMutation(
  current: Omit<InventoryBalance, "id" | "ownerId" | "greenBeanLotId" | "locationId" | "updatedAt">,
  mutation: BalanceMutation,
): Result<Omit<InventoryBalance, "id" | "ownerId" | "greenBeanLotId" | "locationId" | "updatedAt"> & {
  algorithmVersion: string;
}> {
  const next = { ...current };

  if (mutation.kind === "receipt") {
    if (!Number.isInteger(mutation.quantityGrams) || mutation.quantityGrams <= 0) {
      return err("INVALID_INPUT", "入库数量必须为正整数克");
    }
    next.onHandGrams += mutation.quantityGrams;
    next[qualityField(mutation.qualityStatus)] += mutation.quantityGrams;
  } else if (mutation.kind === "reversal_out") {
    if (!Number.isInteger(mutation.quantityGrams) || mutation.quantityGrams <= 0) {
      return err("INVALID_INPUT", "冲销数量必须为正整数克");
    }
    const field = qualityField(mutation.qualityStatus);
    if (next[field] < mutation.quantityGrams) {
      return err("INSUFFICIENT_STOCK", "冲销质量层数量不足", {
        field,
        have: next[field],
        need: mutation.quantityGrams,
      });
    }
    if (next.onHandGrams < mutation.quantityGrams) {
      return err("INSUFFICIENT_STOCK", "冲销实物库存不足");
    }
    // 若冲销已放行层，预留不得超过冲销后 released
    next[field] -= mutation.quantityGrams;
    next.onHandGrams -= mutation.quantityGrams;
    if (next.reservedQty > next.releasedQty) {
      return err(
        "INSUFFICIENT_STOCK",
        "冲销后预留将超过已放行数量，请先释放预留",
      );
    }
  } else if (mutation.kind === "quality_release") {
    if (!Number.isInteger(mutation.quantityGrams) || mutation.quantityGrams <= 0) {
      return err("INVALID_INPUT", "放行数量必须为正整数克");
    }
    if (next.pendingQty < mutation.quantityGrams) {
      return err("INSUFFICIENT_STOCK", "待检数量不足，无法放行");
    }
    next.pendingQty -= mutation.quantityGrams;
    next.releasedQty += mutation.quantityGrams;
  } else if (mutation.kind === "reserve") {
    const available = calculateAvailableQty(next.releasedQty, next.reservedQty);
    if (!available.ok) return available;
    if (mutation.quantityGrams > available.value) {
      return err("INSUFFICIENT_STOCK", "可用库存不足，无法预留", {
        available: available.value,
        requested: mutation.quantityGrams,
      });
    }
    next.reservedQty += mutation.quantityGrams;
  } else if (mutation.kind === "release_reservation") {
    if (next.reservedQty < mutation.quantityGrams) {
      return err("INSUFFICIENT_STOCK", "预留数量不足，无法释放");
    }
    next.reservedQty -= mutation.quantityGrams;
  } else if (mutation.kind === "issue_out") {
    if (!Number.isInteger(mutation.quantityGrams) || mutation.quantityGrams <= 0) {
      return err("INVALID_INPUT", "领料数量必须为正整数克");
    }
    const available = calculateAvailableQty(next.releasedQty, next.reservedQty);
    if (!available.ok) return available;
    if (mutation.quantityGrams > available.value) {
      return err("INSUFFICIENT_STOCK", "可用已放行库存不足，无法领料", {
        available: available.value,
        requested: mutation.quantityGrams,
      });
    }
    if (next.onHandGrams < mutation.quantityGrams) {
      return err("INSUFFICIENT_STOCK", "实物库存不足，无法领料");
    }
    next.onHandGrams -= mutation.quantityGrams;
    next.releasedQty -= mutation.quantityGrams;
  } else if (mutation.kind === "return_in") {
    if (!Number.isInteger(mutation.quantityGrams) || mutation.quantityGrams <= 0) {
      return err("INVALID_INPUT", "退料数量必须为正整数克");
    }
    next.onHandGrams += mutation.quantityGrams;
    next.releasedQty += mutation.quantityGrams;
  }

  const layers = validateQualityLayers({
    onHandGrams: next.onHandGrams,
    releasedQty: next.releasedQty,
    pendingQty: next.pendingQty,
    quarantinedQty: next.quarantinedQty,
    rejectedQty: next.rejectedQty,
  });
  if (!layers.ok) return layers;

  if (next.reservedQty > next.releasedQty) {
    return err("INVALID_INPUT", "预留不得超过已放行数量");
  }

  return ok({
    ...next,
    algorithmVersion: INVENTORY_POSTING_ALGORITHM_VERSION,
  });
}

export function emptyBalanceProjection() {
  return {
    onHandGrams: 0,
    releasedQty: 0,
    pendingQty: 0,
    quarantinedQty: 0,
    rejectedQty: 0,
    reservedQty: 0,
  };
}

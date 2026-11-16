import { err, ok, type Result } from "./result";

export const ROAST_BATCH_ALGORITHM_VERSION = "roast-batch-v1";

export type RoastBatchStatus =
  | "draft"
  | "ready"
  | "roasting"
  | "awaiting_review"
  | "completed"
  | "cancelled";

export type RoastBatchEventType =
  | "charge"
  | "tp"
  | "yellow"
  | "fcs"
  | "fce"
  | "drop";

const TRANSITIONS: Record<RoastBatchStatus, RoastBatchStatus[]> = {
  draft: ["ready", "cancelled"],
  ready: ["roasting", "cancelled"],
  roasting: ["awaiting_review", "completed", "cancelled"],
  awaiting_review: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export function canTransition(
  from: RoastBatchStatus,
  to: RoastBatchStatus,
): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(
  from: RoastBatchStatus,
  to: RoastBatchStatus,
): Result<void> {
  if (!canTransition(from, to)) {
    return err("CONFLICT", `烘焙批次不能从 ${from} 转到 ${to}`, {
      from,
      to,
      allowed: TRANSITIONS[from],
    });
  }
  return ok(undefined);
}

/** 净消耗（克）= 已领料 − 已退料 */
export function calculateNetIssuedGrams(
  issuedGrams: number,
  returnedGrams: number,
): Result<number> {
  if (
    !Number.isInteger(issuedGrams) ||
    !Number.isInteger(returnedGrams) ||
    issuedGrams < 0 ||
    returnedGrams < 0
  ) {
    return err("INVALID_INPUT", "领料/退料数量必须为非负整数克");
  }
  if (returnedGrams > issuedGrams) {
    return err("INVALID_INPUT", "退料不能超过已领料数量", {
      issuedGrams,
      returnedGrams,
    });
  }
  return ok(issuedGrams - returnedGrams);
}

export function validateActualInputGrams(
  actualInputGrams: number,
  netIssuedGrams: number,
): Result<void> {
  if (!Number.isInteger(actualInputGrams) || actualInputGrams <= 0) {
    return err("INVALID_INPUT", "实际投豆重量必须为正整数克");
  }
  if (actualInputGrams > netIssuedGrams) {
    return err(
      "INVALID_INPUT",
      "实际投豆不能超过净领料（已领料 − 已退料）",
      { actualInputGrams, netIssuedGrams },
    );
  }
  return ok(undefined);
}

export function validateReturnGrams(
  returnGrams: number,
  issuedGrams: number,
  alreadyReturnedGrams: number,
): Result<void> {
  if (!Number.isInteger(returnGrams) || returnGrams <= 0) {
    return err("INVALID_INPUT", "退料数量必须为正整数克");
  }
  const remaining = issuedGrams - alreadyReturnedGrams;
  if (returnGrams > remaining) {
    return err("INSUFFICIENT_STOCK", "可退料数量不足", {
      returnGrams,
      remaining,
    });
  }
  return ok(undefined);
}

/**
 * 退料后仍须满足：实际投豆 ≤ 净领料。
 * 即 实际投豆 + 累计退料 ≤ 已领料。
 */
export function validateReturnPreservesActualInput(
  returnGrams: number,
  issuedTotalGrams: number,
  returnedTotalGrams: number,
  actualInputGrams: number | null,
): Result<{ netAfterGrams: number; maxReturnGrams: number }> {
  if (!Number.isInteger(returnGrams) || returnGrams <= 0) {
    return err("INVALID_INPUT", "退料数量必须为正整数克");
  }
  const reserved =
    actualInputGrams != null && actualInputGrams > 0 ? actualInputGrams : 0;
  const maxReturnGrams = Math.max(0, issuedTotalGrams - returnedTotalGrams - reserved);
  const netAfterGrams = issuedTotalGrams - returnedTotalGrams - returnGrams;
  if (returnGrams > maxReturnGrams) {
    return err(
      "INVALID_INPUT",
      "退料后净领料将少于实际投豆：实际投豆 + 退料不能超过已领料",
      {
        returnGrams,
        maxReturnGrams,
        actualInputGrams: reserved,
        issuedTotalGrams,
        returnedTotalGrams,
      },
    );
  }
  return ok({ netAfterGrams, maxReturnGrams });
}

export type CompletenessInput = {
  hasInputs: boolean;
  actualInputGrams: number | null;
  dropOutputGrams: number | null;
  hasChargeEvent: boolean;
  hasDropEvent: boolean;
};

/** 最低完整度：有投入、实际投豆、下豆重量、Charge/Drop 事件 */
export function evaluateCompleteness(
  input: CompletenessInput,
): Result<{ complete: boolean; missing: string[] }> {
  const missing: string[] = [];
  if (!input.hasInputs) missing.push("生豆投入行");
  if (input.actualInputGrams === null || input.actualInputGrams <= 0) {
    missing.push("实际投豆重量");
  }
  if (input.dropOutputGrams === null || input.dropOutputGrams < 0) {
    missing.push("下豆重量");
  }
  if (!input.hasChargeEvent) missing.push("入豆（Charge）事件");
  if (!input.hasDropEvent) missing.push("下豆（Drop）事件");
  return ok({
    complete: missing.length === 0,
    missing,
  });
}

/**
 * P1-4：完成烘焙时的质量守恒。
 * - 下豆 ≤ 实际投豆
 * - 损耗 = 实际投豆 − 下豆；损耗>0 须有原因
 * - 净领料须等于实际投豆（未投入部分须先退料）
 */
export function validateFinishMassBalance(input: {
  netIssuedGrams: number;
  actualInputGrams: number;
  dropOutputGrams: number;
  lossReason?: string | null;
}): Result<{ lossGrams: number }> {
  const {
    netIssuedGrams,
    actualInputGrams,
    dropOutputGrams,
    lossReason,
  } = input;
  if (
    !Number.isInteger(netIssuedGrams) ||
    !Number.isInteger(actualInputGrams) ||
    !Number.isInteger(dropOutputGrams) ||
    netIssuedGrams < 0 ||
    actualInputGrams <= 0 ||
    dropOutputGrams < 0
  ) {
    return err("INVALID_INPUT", "烘焙重量须为有效非负整数克");
  }
  if (dropOutputGrams > actualInputGrams) {
    return err(
      "INVALID_INPUT",
      "下豆重量不能超过实际投豆：请核对称重或补登记损耗说明前的数据",
      { dropOutputGrams, actualInputGrams },
    );
  }
  if (actualInputGrams !== netIssuedGrams) {
    return err(
      "CONFLICT",
      "完成前须使实际投豆等于净领料（未投入部分请先退料）",
      { actualInputGrams, netIssuedGrams },
    );
  }
  const lossGrams = actualInputGrams - dropOutputGrams;
  if (lossGrams > 0 && !lossReason?.trim()) {
    return err("INVALID_INPUT", "有烘焙损耗时须填写损耗原因");
  }
  return ok({ lossGrams });
}

/** 更新重量时禁止下豆超过投豆（P1-4） */
export function validateDropNotAboveActual(
  actualInputGrams: number,
  dropOutputGrams: number,
): Result<void> {
  if (
    !Number.isInteger(actualInputGrams) ||
    !Number.isInteger(dropOutputGrams) ||
    actualInputGrams <= 0 ||
    dropOutputGrams < 0
  ) {
    return err("INVALID_INPUT", "烘焙重量须为有效整数克");
  }
  if (dropOutputGrams > actualInputGrams) {
    return err("INVALID_INPUT", "下豆重量不能超过实际投豆", {
      dropOutputGrams,
      actualInputGrams,
    });
  }
  return ok(undefined);
}

export function nextBatchCode(date: Date, seq: number): string {
  const y = date.getUTCFullYear().toString().slice(2);
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `RB-${y}${m}${d}-${String(seq).padStart(3, "0")}`;
}

import type { DomainErrorCode } from "@/domain/result";

/** 将领域错误码映射为业务可读说明（禁止只展示 500）。 */
export function explainDomainError(
  code: string | undefined,
  fallbackMessage?: string,
): string {
  if (code === "ENTITLEMENT_REQUIRED") {
    return "当前套餐未开放此操作，请在工作室设置中查看会员权益。";
  }

  const known: Partial<Record<DomainErrorCode, string>> = {
    INVALID_INPUT: "输入无效：请检查数量单位（须为正整数克）与必填项。",
    UNIT_MISMATCH: "单位不一致：请确认温度/重量单位后再提交。",
    INSUFFICIENT_DATA: "数据不足：样本过少或覆盖不足，无法可靠计算。",
    TIME_NOT_MONOTONIC: "时间序列非单调递增：请检查曲线时间戳后再导入。",
    DUPLICATE_TIMESTAMP: "存在重复时间戳：请先确认导入合并策略。",
    LARGE_DATA_GAP: "数据缺口过大：此区间无法可靠计算 RoR，请勿跨缺口插值。",
    INVALID_EVENT_ORDER: "事件顺序不合法：Charge / Yellow / FCs / Drop 须按时间递增。",
    NEGATIVE_QUANTITY: "数量不能为负：请核对入库/冲销克数。",
    INSUFFICIENT_STOCK: "库存不足：可用量不够完成本次预留、领料或冲销。",
    QUALITY_BLOCKED:
      "质量状态不允许该操作：杯测未完成不可放行熟豆；仅已放行库存可预留/销售分配。",
    CONFLICT: "单据状态冲突：可能已过账或幂等键已被占用。",
    NOT_FOUND: "找不到对应记录：请确认 Lot、仓位或单据仍存在。",
    COST_UNAVAILABLE: "无法计算成本：请先补齐生豆入库成本与烘焙出豆记录。",
  };

  if (code && code in known) {
    const mapped = known[code as DomainErrorCode];
    if (mapped) {
      return fallbackMessage ? `${mapped}（${fallbackMessage}）` : mapped;
    }
  }

  if (fallbackMessage && fallbackMessage.trim()) {
    return fallbackMessage;
  }

  return "操作失败：请稍后重试；若持续出现，请查看单据状态与库存流水。";
}

export function explainHttpFailure(status: number, bodyMessage?: string): string {
  if (status >= 500) {
    return bodyMessage
      ? `服务暂时不可用：${bodyMessage}`
      : "服务暂时不可用：库存事务未能完成，请稍后重试，勿重复连点过账。";
  }
  return explainDomainError(undefined, bodyMessage);
}

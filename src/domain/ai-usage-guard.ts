/**
 * AI 最小成本/限流护栏：无预算配置不允许无限调用。
 * 不捏造单价；仅记录次数与阻断原因。
 */

export const AI_USAGE_GUARD_VERSION = "ai-usage-guard-v1";

export type AiUsageBudget = {
  /** 未配置则拒绝调用 */
  maxCallsPerDay: number | null;
  maxConcurrent: number;
};

export type AiUsageState = {
  callsToday: number;
  inFlight: number;
  /** 同一输入指纹的进行中请求 */
  inflightKeys: Set<string>;
};

export function defaultAiUsageBudgetFromEnv(): AiUsageBudget {
  const raw = process.env.AI_MAX_CALLS_PER_DAY?.trim();
  const maxCallsPerDay =
    raw && Number.isFinite(Number(raw)) ? Number(raw) : null;
  return {
    maxCallsPerDay,
    maxConcurrent: 2,
  };
}

export function canStartAiCall(
  budget: AiUsageBudget,
  state: AiUsageState,
  dedupeKey: string,
): { allowed: boolean; reason?: string } {
  if (budget.maxCallsPerDay == null) {
    return {
      allowed: false,
      reason: "未配置 AI 日调用预算（AI_MAX_CALLS_PER_DAY），禁止无限调用",
    };
  }
  if (state.callsToday >= budget.maxCallsPerDay) {
    return { allowed: false, reason: "已达日调用配额" };
  }
  if (state.inFlight >= budget.maxConcurrent) {
    return { allowed: false, reason: "并发超限" };
  }
  if (state.inflightKeys.has(dedupeKey)) {
    return { allowed: false, reason: "相同请求进行中（并发去重）" };
  }
  return { allowed: true };
}

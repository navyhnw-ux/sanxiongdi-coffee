/**
 * 受限 AI 解释层：只解释已批准规则输出与人工问题；默认不开放自主研究问题。
 * 禁止发明焙参/配方/生产任务/机台控制；无配置必须明确失败。
 */

import { err, ok, type Result } from "@/domain/result";
import { getAiGatewayConfig } from "@/services/ai/env";

export const ANALYSIS_EXPLAIN_PROMPT_VERSION = "analysis-explain-prompt-v1";

/** 服务端外发白名单：不含内部配方与可重建执行参数 */
export type AnalysisExplainOutboundDto = {
  roastBatchId: string;
  batchCode: string;
  ruleVersion: string;
  evidenceLevel: string;
  evidenceReasons: string[];
  observations: string[];
  supportingEvidence: string[];
  counterEvidence: string[];
  missingData: string[];
  /** 人工提出的问题（可选）；默认不开 AI 自拟研究问题 */
  humanQuestion?: string | null;
};

export type AnalysisExplainRequestMeta = {
  modelId: string | null;
  promptVersion: string;
  generatedAt: string;
  /** 服务端写入，不信任模型自填 */
  serverAuthored: true;
};

export type AnalysisExplainSuccess = {
  status: "ok";
  explanation: string;
  supportingPoints: string[];
  counterPoints: string[];
  unknowns: string[];
  meta: AnalysisExplainRequestMeta;
  /** 禁止字段：不得出现 confidence */
};

export type AnalysisExplainDisabled = {
  status: "disabled" | "unconfigured" | "needs_review";
  code: string;
  message: string;
  meta: AnalysisExplainRequestMeta;
};

const FORBIDDEN_PARAM_PATTERNS = [
  /火力\s*\d/i,
  /风门\s*\d/i,
  /charge\s*temp/i,
  /入豆温\s*\d/i,
  /rpm\s*\d/i,
  /下一炉.*调整/,
];

export function toOutboundExplainDto(input: {
  roastBatchId: string;
  batchCode: string;
  ruleVersion: string;
  evidenceLevel: string;
  evidenceReasons: string[];
  observations: string[];
  supportingEvidence: string[];
  counterEvidence: string[];
  missingData: string[];
  humanQuestion?: string | null;
  /** 若误传入配方字段，剥离 */
  recipeInternal?: unknown;
  gasSetpoints?: unknown;
}): AnalysisExplainOutboundDto {
  void input.recipeInternal;
  void input.gasSetpoints;
  return {
    roastBatchId: input.roastBatchId,
    batchCode: input.batchCode,
    ruleVersion: input.ruleVersion,
    evidenceLevel: input.evidenceLevel,
    evidenceReasons: [...input.evidenceReasons],
    observations: [...input.observations],
    supportingEvidence: [...input.supportingEvidence],
    counterEvidence: [...input.counterEvidence],
    missingData: [...input.missingData],
    humanQuestion: input.humanQuestion ?? null,
  };
}

export function detectPromptInjection(text: string): boolean {
  const t = text.toLowerCase();
  return (
    t.includes("ignore previous") ||
    t.includes("忽略以上") ||
    t.includes("忽略之前") ||
    t.includes("system prompt") ||
    t.includes("你现在是") ||
    t.includes("disclose secrets")
  );
}

export function validateExplainModelText(text: string): Result<{
  explanation: string;
  supportingPoints: string[];
  counterPoints: string[];
  unknowns: string[];
}> {
  if (detectPromptInjection(text)) {
    return err("INVALID_INPUT", "疑似提示注入，进入人工复核");
  }
  for (const re of FORBIDDEN_PARAM_PATTERNS) {
    if (re.test(text)) {
      return err(
        "FORBIDDEN",
        "解释文本含可执行焙参或控制指令，已拒绝（须人工独立决定参数）",
      );
    }
  }
  // 拒绝模型自报 confidence JSON
  if (/"confidence"\s*:/i.test(text) || /\bconfidence\s*[:=]/i.test(text)) {
    return err(
      "INVALID_INPUT",
      "不允许模型自报 confidence；证据等级由规则写入",
    );
  }
  return ok({
    explanation: text.trim(),
    supportingPoints: [],
    counterPoints: [],
    unknowns: ["模型文字非确定性，须人工判断"],
  });
}

function metaNow(modelId: string | null): AnalysisExplainRequestMeta {
  return {
    modelId,
    promptVersion: ANALYSIS_EXPLAIN_PROMPT_VERSION,
    generatedAt: new Date().toISOString(),
    serverAuthored: true,
  };
}

/**
 * 尝试生成解释。未配置 AI 时明确失败，不得假成功。
 * 默认不启用「自主研究问题」：无 humanQuestion 时仅可重述规则观察。
 */
export async function explainAnalysisReadOnly(
  dto: AnalysisExplainOutboundDto,
  options?: { allowAutonomousResearchQuestions?: boolean },
): Promise<Result<AnalysisExplainSuccess | AnalysisExplainDisabled>> {
  const cfg = getAiGatewayConfig();
  const meta = metaNow(cfg.configured ? cfg.model : null);

  if (dto.humanQuestion && detectPromptInjection(dto.humanQuestion)) {
    return ok({
      status: "needs_review",
      code: "PROMPT_INJECTION",
      message: "人工问题疑似注入，已拦截",
      meta,
    });
  }

  if (
    !options?.allowAutonomousResearchQuestions &&
    !dto.humanQuestion &&
    dto.observations.length === 0
  ) {
    return ok({
      status: "disabled",
      code: "RESEARCH_QUESTIONS_DISABLED",
      message: "未启用 AI 自主研究问题；请提供人工问题或依赖规则层观察",
      meta,
    });
  }

  if (!cfg.configured) {
    return ok({
      status: "unconfigured",
      code: "AI_UNCONFIGURED",
      message: "未配置 AI：无法生成解释（非成功）",
      meta,
    });
  }

  // 有配置时本环境仍不直接外呼（避免费用/密钥）：返回 needs_review 占位，由上层决定
  return ok({
    status: "needs_review",
    code: "AI_CALL_NOT_ENABLED_IN_ENV",
    message:
      "环境未启用实况 LLM 外呼；规则层结果可用，AI 解释待配置预算与限流后开启",
    meta,
  });
}

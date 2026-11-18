import type { CurveValidationReport } from "./curve-validation";
import type { PhaseMetrics } from "./types";

/** 试验规则版本：非已验证生产模型，仅供同机比较与实验设计。 */
export const SUGGESTION_RULE_VERSION = "suggestion-rules-v1-experimental";

export const SUGGESTION_DISCLAIMER =
  "建议 / 试验 — 非已验证结论；不得自动写入生产参数。";

export type RecommendationLevel = "L0" | "L1" | "L2" | "L3" | "L4";

export type Comparability = "high" | "partial" | "low";

export type EvidenceItem = {
  kind: string;
  summary: string;
};

export type ProposedExperiment = {
  objective: string;
  baselineBatchId: string;
  changeOnePrimaryVariable: string;
  keepConstant: string[];
  recordDuringRoast: string[];
  evaluateBy: string[];
  stopConditions: string[];
};

export type RoastRecommendation = {
  level: RecommendationLevel;
  title: string;
  observation: string;
  supportingEvidence: EvidenceItem[];
  counterEvidence: EvidenceItem[];
  missingData: string[];
  comparability: Comparability;
  hypothesis?: string;
  proposedExperiment?: ProposedExperiment;
  risks: string[];
  userConfirmationRequired: true;
  modelOrRuleVersion: string;
  disclaimer: string;
};

/**
 * 样本门槛：未通过产品验证前不得硬编码为「行业标准」。
 * 未达门槛时只给历史与 L0–L2，不发 L3/L4「模型预测」。
 */
export type SuggestionSampleGate = {
  minSameMachineBatchesForL3: number;
  minCuppingSessionsForL3: number;
  minIndependentBatchesForL3: number;
  chargeWeightToleranceRatio: number;
};

/**
 * 试验性保守门槛（非行业标准、非统计证明）。
 * 未达门槛时只给历史与 L0–L2，并明确降级提示；不得据此宣称 L3 科学成立。
 */
export const DEFAULT_SUGGESTION_SAMPLE_GATE: SuggestionSampleGate = {
  minSameMachineBatchesForL3: 3,
  minCuppingSessionsForL3: 2,
  minIndependentBatchesForL3: 3,
  chargeWeightToleranceRatio: 0.15,
};

export type BatchFingerprint = {
  batchId: string;
  batchCode: string;
  /** 烘焙状态：正式历史仅 completed / awaiting_review */
  status: string;
  /** 同炉重导收敛键；优先于 batchCode 去重 */
  analysisEntityKey: string | null;
  machineId: string | null;
  plannedInputGrams: number | null;
  actualInputGrams: number | null;
  greenLotIds: string[];
  hasCurve: boolean;
  qualityLabel: CurveValidationReport["qualityLabel"] | null;
  qualityNotes: string[];
  phaseMetrics: PhaseMetrics | null;
  eventTypes: string[];
  /** FCs 是否人工确认（imported / algorithm_suggested 不算确认） */
  confirmedFcs: boolean;
  hasGasOrAirflowEvents: boolean;
  cuppingSessionCount: number;
  cuppingScorerCount: number;
  meanCuppingTotal: number | null;
  isDemo: boolean;
};

export type SimilarBatchMatch = {
  batchId: string;
  batchCode: string;
  machineId: string | null;
  plannedInputGrams: number | null;
  sharedGreenLotIds: string[];
  score: number;
  comparability: Comparability;
  reasons: string[];
  phaseMetrics: PhaseMetrics | null;
  meanCuppingTotal: number | null;
  isDemo: boolean;
};

export type DataQualityDiagnosis = {
  overallLabel: CurveValidationReport["qualityLabel"] | "events_pending" | "no_curve";
  blocking: boolean;
  notes: string[];
  recommendations: RoastRecommendation[];
};

function recommendationBase(
  partial: Omit<
    RoastRecommendation,
    "userConfirmationRequired" | "modelOrRuleVersion" | "disclaimer"
  >,
): RoastRecommendation {
  return {
    ...partial,
    userConfirmationRequired: true,
    modelOrRuleVersion: SUGGESTION_RULE_VERSION,
    disclaimer: SUGGESTION_DISCLAIMER,
  };
}

function chargeGrams(fp: BatchFingerprint): number | null {
  return fp.actualInputGrams ?? fp.plannedInputGrams;
}

/**
 * 同机可比性打分：跨机直接记低可比，禁止把温度/火力数字当同一目标迁移。
 */
export function scoreBatchSimilarity(
  subject: BatchFingerprint,
  candidate: BatchFingerprint,
  gate: SuggestionSampleGate = DEFAULT_SUGGESTION_SAMPLE_GATE,
): SimilarBatchMatch {
  const reasons: string[] = [];
  let score = 0;

  if (!subject.machineId || !candidate.machineId) {
    reasons.push("缺少机器信息，可比性低");
    return {
      batchId: candidate.batchId,
      batchCode: candidate.batchCode,
      machineId: candidate.machineId,
      plannedInputGrams: candidate.plannedInputGrams,
      sharedGreenLotIds: [],
      score: 0,
      comparability: "low",
      reasons,
      phaseMetrics: candidate.phaseMetrics,
      meanCuppingTotal: candidate.meanCuppingTotal,
      isDemo: candidate.isDemo,
    };
  }

  if (subject.machineId !== candidate.machineId) {
    reasons.push("不同机器：不得直接迁移温度、火力或 RoR 数值");
    return {
      batchId: candidate.batchId,
      batchCode: candidate.batchCode,
      machineId: candidate.machineId,
      plannedInputGrams: candidate.plannedInputGrams,
      sharedGreenLotIds: [],
      score: 0,
      comparability: "low",
      reasons,
      phaseMetrics: candidate.phaseMetrics,
      meanCuppingTotal: candidate.meanCuppingTotal,
      isDemo: candidate.isDemo,
    };
  }

  score += 40;
  reasons.push("同一烘焙机");

  const shared = subject.greenLotIds.filter((id) =>
    candidate.greenLotIds.includes(id),
  );
  if (shared.length > 0) {
    score += 25;
    reasons.push(`共享生豆 Lot ${shared.length} 个`);
  } else if (subject.greenLotIds.length === 0 || candidate.greenLotIds.length === 0) {
    reasons.push("生豆 Lot 信息不完整");
  } else {
    score += 5;
    reasons.push("生豆 Lot 不同：仅作同机参考");
  }

  const a = chargeGrams(subject);
  const b = chargeGrams(candidate);
  if (a != null && b != null && a > 0) {
    const ratio = Math.abs(a - b) / a;
    if (ratio <= gate.chargeWeightToleranceRatio) {
      score += 20;
      reasons.push(
        `投豆量接近（差 ${(ratio * 100).toFixed(1)}%，容差 ${(gate.chargeWeightToleranceRatio * 100).toFixed(0)}%）`,
      );
    } else {
      score += 5;
      reasons.push(`投豆量差异较大（差 ${(ratio * 100).toFixed(1)}%）`);
    }
  } else {
    reasons.push("缺少投豆量，无法评估批量可比性");
  }

  if (candidate.hasCurve) {
    score += 10;
    reasons.push("有曲线分析");
  }
  if (candidate.cuppingSessionCount > 0) {
    score += 5;
    reasons.push(`有杯测 ${candidate.cuppingSessionCount} 次`);
  }

  const comparability: Comparability =
    score >= 75 ? "high" : score >= 45 ? "partial" : "low";

  return {
    batchId: candidate.batchId,
    batchCode: candidate.batchCode,
    machineId: candidate.machineId,
    plannedInputGrams: candidate.plannedInputGrams,
    sharedGreenLotIds: shared,
    score: Math.min(100, score),
    comparability,
    reasons,
    phaseMetrics: candidate.phaseMetrics,
    meanCuppingTotal: candidate.meanCuppingTotal,
    isDemo: candidate.isDemo,
  };
}

export function rankSimilarBatches(
  subject: BatchFingerprint,
  candidates: BatchFingerprint[],
  options?: { limit?: number; gate?: SuggestionSampleGate; minScore?: number },
): SimilarBatchMatch[] {
  const gate = options?.gate ?? DEFAULT_SUGGESTION_SAMPLE_GATE;
  const minScore = options?.minScore ?? 40;
  const limit = options?.limit ?? 8;

  return candidates
    .filter((c) => c.batchId !== subject.batchId)
    .map((c) => scoreBatchSimilarity(subject, c, gate))
    .filter((m) => m.score >= minScore && m.comparability !== "low")
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function diagnoseSuggestionDataQuality(
  subject: BatchFingerprint,
): DataQualityDiagnosis {
  const recommendations: RoastRecommendation[] = [];
  const notes: string[] = [...subject.qualityNotes];
  let overall: DataQualityDiagnosis["overallLabel"] = "good";
  let blocking = false;

  if (!subject.hasCurve) {
    overall = "no_curve";
    blocking = true;
    notes.push("尚无曲线文件：无法做可靠曲线差异描述");
    recommendations.push(
      recommendationBase({
        level: "L0",
        title: "缺少曲线数据",
        observation: "本批次尚未导入可用的曲线分析，建议引擎无法比较 RoR 或阶段占比。",
        supportingEvidence: [],
        counterEvidence: [],
        missingData: ["曲线采样文件", "质量校验报告"],
        comparability: "low",
        risks: ["在无曲线时给出参数建议属于规格禁止行为"],
      }),
    );
  } else if (
    subject.qualityLabel === "poor" ||
    subject.qualityLabel === "probe_suspect"
  ) {
    overall = subject.qualityLabel;
    blocking = true;
    recommendations.push(
      recommendationBase({
        level: "L0",
        title: "曲线数据质量阻断建议",
        observation: `质量标签为「${subject.qualityLabel}」：存在探针异常、大缺口或严重标记，不得据此推断病因或给出操作幅度。`,
        supportingEvidence: subject.qualityNotes.map((n) => ({
          kind: "quality_note",
          summary: n,
        })),
        counterEvidence: [],
        missingData: ["可靠探针校准记录（若适用）"],
        comparability: "low",
        risks: ["尖峰或缺口可能导致假阳性 RoR crash/flick 标签"],
      }),
    );
  } else if (subject.qualityLabel === "gaps") {
    overall = "gaps";
    notes.push("存在时间缺口：缺口区间不得插值计算 RoR");
    recommendations.push(
      recommendationBase({
        level: "L0",
        title: "曲线存在时间缺口",
        observation: "采样存在超过允许阈值的时间缺口，相关区间的 RoR 不可用于比较结论。",
        supportingEvidence: subject.qualityNotes.map((n) => ({
          kind: "quality_note",
          summary: n,
        })),
        counterEvidence: [],
        missingData: [],
        comparability: "partial",
        risks: ["跨缺口比较会夸大或掩盖真实差异"],
      }),
    );
  }

  const needEvents = ["charge", "drop"] as const;
  const missingEvents = needEvents.filter((e) => !subject.eventTypes.includes(e));
  if (missingEvents.length > 0) {
    if (overall === "good") overall = "events_pending";
    recommendations.push(
      recommendationBase({
        level: "L0",
        title: "关键事件缺失",
        observation: `缺少 ${missingEvents.join("、")} 事件，阶段时长与 DTR 描述不可靠。`,
        supportingEvidence: [],
        counterEvidence: [],
        missingData: missingEvents.map((e) => `事件 ${e}`),
        comparability: "low",
        risks: ["事件不全时不得声称控制动作导致曲线变化"],
      }),
    );
  }

  if (subject.eventTypes.includes("fcs") && !subject.confirmedFcs) {
    if (overall === "good") overall = "events_pending";
    notes.push("一爆开始（FCs）尚未人工确认");
    recommendations.push(
      recommendationBase({
        level: "L0",
        title: "一爆事件待确认",
        observation: "检测到 FCs 标记，但来源非人工确认；发展段比较仅作观察。",
        supportingEvidence: [
          { kind: "event", summary: "FCs 来源为导入或算法建议，非人工确认" },
        ],
        counterEvidence: [],
        missingData: ["人工确认的 FCs 时刻"],
        comparability: "partial",
        risks: ["误标 FCs 会扭曲发展时间比"],
      }),
    );
  }

  return { overallLabel: overall, blocking, notes, recommendations };
}

function meanDevelopmentRatio(
  matches: SimilarBatchMatch[],
): number | null {
  const values = matches
    .map((m) => m.phaseMetrics?.developmentRatioPercent)
    .filter((v): v is number => v != null && Number.isFinite(v));
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function evaluateSampleGate(
  subject: BatchFingerprint,
  similar: SimilarBatchMatch[],
  gate: SuggestionSampleGate = DEFAULT_SUGGESTION_SAMPLE_GATE,
): {
  passesL3: boolean;
  sameMachineCount: number;
  cuppingSessionTotal: number;
  independentBatchCount: number;
  reasons: string[];
} {
  const sameMachineCount = similar.filter((m) => m.comparability !== "low").length;
  const cuppingSessionTotal =
    subject.cuppingSessionCount +
    similar.reduce((s, m) => s + (m.meanCuppingTotal != null ? 1 : 0), 0);
  const independentBatchCount = 1 + sameMachineCount;
  const reasons: string[] = [];

  if (sameMachineCount < gate.minSameMachineBatchesForL3) {
    reasons.push(
      `同机可比批次 ${sameMachineCount} < 门槛 ${gate.minSameMachineBatchesForL3}`,
    );
  }
  if (cuppingSessionTotal < gate.minCuppingSessionsForL3) {
    reasons.push(
      `可用杯测样本约 ${cuppingSessionTotal} < 门槛 ${gate.minCuppingSessionsForL3}`,
    );
  }
  if (independentBatchCount < gate.minIndependentBatchesForL3) {
    reasons.push(
      `独立批次数 ${independentBatchCount} < 门槛 ${gate.minIndependentBatchesForL3}`,
    );
  }

  return {
    passesL3: reasons.length === 0,
    sameMachineCount,
    cuppingSessionTotal,
    independentBatchCount,
    reasons,
  };
}

/**
 * 由规则生成建议：不编造 AI 信心分；不给跨机数字迁移；不自动写生产参数。
 * 本试验版本不产出 L4（经验规则须多批次验证后开放）。
 */
export function buildRecommendations(input: {
  subject: BatchFingerprint;
  similar: SimilarBatchMatch[];
  gate?: SuggestionSampleGate;
}): RoastRecommendation[] {
  const gate = input.gate ?? DEFAULT_SUGGESTION_SAMPLE_GATE;
  const { subject, similar } = input;
  const out: RoastRecommendation[] = [];

  const quality = diagnoseSuggestionDataQuality(subject);
  out.push(...quality.recommendations);

  if (similar.length === 0) {
    out.push(
      recommendationBase({
        level: "L1",
        title: "暂无同机可比历史",
        observation:
          "当前没有达到最低可比分数的同机历史批次。仅可查看本批记录，不显示模型预测。",
        supportingEvidence: subject.machineId
          ? [{ kind: "machine", summary: `机器 ${subject.machineId}` }]
          : [],
        counterEvidence: [],
        missingData: ["同机历史批次", "相近投豆量与生豆 Lot"],
        comparability: "low",
        risks: ["样本不足时任何「最佳曲线」声明均无效"],
      }),
    );
    return out;
  }

  const top = similar[0]!;
  out.push(
    recommendationBase({
      level: "L1",
      title: "同机历史批次已检索",
      observation: `找到 ${similar.length} 条同机可比参考；最高分 ${top.batchCode}（${top.score} 分，可比性 ${top.comparability}）。以下仅为差异描述，不是处方。`,
      supportingEvidence: top.reasons.map((r) => ({
        kind: "similarity",
        summary: r,
      })),
      counterEvidence: [],
      missingData: [],
      comparability: top.comparability,
      risks: ["选择偏差：若只保存成功批次，历史分布可能偏乐观"],
    }),
  );

  if (quality.blocking) {
    return out;
  }

  const subDev = subject.phaseMetrics?.developmentRatioPercent ?? null;
  const refDev = meanDevelopmentRatio(similar);
  if (subDev != null && refDev != null) {
    const delta = subDev - refDev;
    const abs = Math.abs(delta);
    if (abs >= 1.5) {
      out.push(
        recommendationBase({
          level: "L1",
          title: "发展段占比相对同机参考有差异",
          observation: `本批发展段占比 ${subDev.toFixed(1)}%，同机参考均值 ${refDev.toFixed(1)}%（差 ${delta >= 0 ? "+" : ""}${delta.toFixed(1)} 个百分点）。此为观察，不是固定 DTR 目标。`,
          supportingEvidence: [
            {
              kind: "phase",
              summary: `算法 ${subject.phaseMetrics?.algorithmVersion ?? "phase-metrics"}`,
            },
            {
              kind: "sample",
              summary: `参考批次数 ${similar.filter((m) => m.phaseMetrics?.developmentRatioPercent != null).length}`,
            },
          ],
          counterEvidence: subject.confirmedFcs
            ? []
            : [{ kind: "event", summary: "FCs 未人工确认，发展段可能偏差" }],
          missingData: subject.hasGasOrAirflowEvents
            ? []
            : ["火力/风量操作事件（缺失时不得归因控制动作）"],
          comparability: top.comparability,
          risks: ["禁止将某一固定 DTR 区间当作所有咖啡目标"],
        }),
      );

      out.push(
        recommendationBase({
          level: "L2",
          title: "候选假设：发展段差异原因未区分",
          observation: "观察到发展段占比相对同机参考偏移，但现有证据不足以指定唯一病因。",
          supportingEvidence: [
            {
              kind: "observation",
              summary: `发展段差 ${delta >= 0 ? "+" : ""}${delta.toFixed(1)} pp`,
            },
          ],
          counterEvidence: [
            {
              kind: "limit",
              summary: "杯测词汇或单一 RoR 标签不能推断唯一病因",
            },
          ],
          missingData: [
            ...(subject.hasGasOrAirflowEvents ? [] : ["完整火力/风量事件"]),
            ...(subject.cuppingSessionCount > 0 ? [] : ["本批杯测"]),
            "探针校准时间",
          ],
          comparability: top.comparability === "high" ? "partial" : top.comparability,
          hypothesis:
            "可能与一爆前后能量输入、事件标记时刻或探针响应有关，当前无法区分；仅建议加强观察与记录。",
          risks: ["勿仅凭 RoR crash/flick 标签宣称烘焙失败"],
        }),
      );
    }
  }

  if (
    subject.meanCuppingTotal != null &&
    similar.some((m) => m.meanCuppingTotal != null)
  ) {
    const refCups = similar
      .map((m) => m.meanCuppingTotal)
      .filter((v): v is number => v != null);
    const refMean = refCups.reduce((a, b) => a + b, 0) / refCups.length;
    const cupDelta = subject.meanCuppingTotal - refMean;
    out.push(
      recommendationBase({
        level: "L1",
        title: "杯测总分相对同机参考（观察）",
        observation: `本批杯测均分 ${subject.meanCuppingTotal.toFixed(1)}，同机参考均分 ${refMean.toFixed(1)}（差 ${cupDelta >= 0 ? "+" : ""}${cupDelta.toFixed(1)}）。缺陷标签仅作观察，不推断唯一病因。`,
        supportingEvidence: [
          {
            kind: "cupping",
            summary: `本批会话 ${subject.cuppingSessionCount}，评分者 ${subject.cuppingScorerCount}`,
          },
        ],
        counterEvidence: [],
        missingData:
          subject.cuppingScorerCount < 2 ? ["更多独立评分者"] : [],
        comparability: top.comparability,
        risks: ["单次杯测波动大，不足以支持幅度建议"],
      }),
    );
  }

  const gateEval = evaluateSampleGate(subject, similar, gate);
  if (!gateEval.passesL3) {
    out.push(
      recommendationBase({
        level: "L2",
        title: "样本未达可验证实验门槛",
        observation:
          "当前仅显示历史检索与候选假设，不输出可验证实验幅度，亦不显示模型预测。门槛为试验性保守默认，不是行业标准或独立样本证明。",
        supportingEvidence: [],
        counterEvidence: gateEval.reasons.map((r) => ({
          kind: "sample_gate",
          summary: r,
        })),
        missingData: gateEval.reasons,
        comparability: "partial",
        hypothesis: "需更多同机批次与杯测后再开放 L3 实验设计。",
        risks: [
          "硬编码伪行业样本标准会被误当成科学结论",
          "去重后的批次数不等于统计独立样本",
        ],
      }),
    );
    return out;
  }

  // L3：仅实验设计，不给自动控制或精确火力百分比
  const baseline = similar.find((m) => m.comparability === "high") ?? top;
  out.push(
    recommendationBase({
      level: "L3",
      title: "可验证实验建议（须人工确认）",
      observation:
        "同机历史与杯测样本达到本试验门槛。仅建议小范围、单主变量实验，系统不会自动改写下一批生产参数。",
      supportingEvidence: [
        {
          kind: "sample_gate",
          summary: `同机可比 ${gateEval.sameMachineCount} 批；杯测样本约 ${gateEval.cuppingSessionTotal}`,
        },
        {
          kind: "baseline",
          summary: `建议对照批次 ${baseline.batchCode}`,
        },
      ],
      counterEvidence: [],
      missingData: [],
      comparability: baseline.comparability,
      hypothesis:
        "在保持机器、豆批次与投豆量尽量一致的前提下，一次只改变用户选定的一个主变量，结合杯测验证。",
      proposedExperiment: {
        objective: "验证单一可控变量对杯测与曲线观察指标的影响（非追求固定 DTR）",
        baselineBatchId: baseline.batchId,
        changeOnePrimaryVariable: "由烘焙师选定一项（例如：一爆后风量设定档位，或干燥段目标时长——勿同时改多项）",
        keepConstant: [
          "烘焙机",
          "生豆 Lot（尽量）",
          "投豆量（容差内）",
          "采样与探针设置",
        ],
        recordDuringRoast: [
          "调整时刻与幅度（文字记录即可）",
          "Charge / FCs / Drop 人工确认",
          "异常气味或设备事件",
        ],
        evaluateBy: [
          "同模板杯测总分与观察标签",
          "同机曲线阶段占比差异描述（非目标值）",
        ],
        stopConditions: [
          "曲线数据质量变为 poor / probe_suspect",
          "出现质量隔离或安全相关异常",
          "无法保持单主变量",
        ],
      },
      risks: [
        "不自动写入下一次实际烘焙参数",
        "不得仅凭水分/密度/处理法生成精确入豆温与火力曲线",
      ],
    }),
  );

  return out;
}

export function summarizeSuggestionOpenness(levels: RecommendationLevel[]): {
  maxLevel: RecommendationLevel;
  experimentalOnly: true;
  autoApplyForbidden: true;
} {
  const order: RecommendationLevel[] = ["L0", "L1", "L2", "L3", "L4"];
  let max: RecommendationLevel = "L0";
  for (const level of levels) {
    if (order.indexOf(level) > order.indexOf(max)) max = level;
  }
  return {
    maxLevel: max,
    experimentalOnly: true,
    autoApplyForbidden: true,
  };
}

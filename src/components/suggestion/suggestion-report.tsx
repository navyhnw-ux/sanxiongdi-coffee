"use client";

import Link from "next/link";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/form-alert";
import { MetricValue } from "@/components/ui/metric";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import {
  COMPARABILITY_LABEL,
  RECOMMENDATION_LEVEL_BADGE,
  recommendationLevelTone,
  SUGGESTION_QUALITY_LABEL,
  suggestionQualityTone,
  type SuggestionQualityLabel,
} from "@/lib/suggestion-labels";
import type { SuggestionReport } from "@/services/suggestion-service";
import { PhaseCompareChart } from "./phase-compare-chart";
import { cn } from "@/lib/utils";

export function SuggestionReportView({
  initial,
}: {
  initial: SuggestionReport;
}) {
  const [report, setReport] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function regenerate() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/suggestions/${report.roastBatchId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ persist: true }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(
          explainDomainError(json.error?.code, json.error?.message) ||
            explainHttpFailure(res.status),
        );
        return;
      }
      setReport(json.value as SuggestionReport);
    } catch {
      setError(explainHttpFailure(500));
    } finally {
      setBusy(false);
    }
  }

  const chartRows = [
    {
      name: report.batchCode,
      drying: report.subject.phaseMetrics?.dryingRatioPercent ?? null,
      maillard: report.subject.phaseMetrics?.maillardRatioPercent ?? null,
      development: report.subject.phaseMetrics?.developmentRatioPercent ?? null,
    },
    ...report.similarBatches.slice(0, 4).map((m) => ({
      name: m.batchCode,
      drying: m.phaseMetrics?.dryingRatioPercent ?? null,
      maillard: m.phaseMetrics?.maillardRatioPercent ?? null,
      development: m.phaseMetrics?.developmentRatioPercent ?? null,
    })),
  ].filter(
    (r) => r.drying != null || r.maillard != null || r.development != null,
  );

  const qualityLabel = report.dataQuality
    .overallLabel as SuggestionQualityLabel;

  const description = [
    report.disclaimer,
    `机器 ${report.machineName ?? "未指定"} · 规则 ${report.ruleVersion} · 最高等级 ${report.openness.maxLevel} · 禁止自动下发`,
  ].join(" ");

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
      <Toolbar title={report.batchCode} description={description}>
        <StatusBadge
          label={SUGGESTION_QUALITY_LABEL[qualityLabel]}
          tone={suggestionQualityTone(qualityLabel)}
        />
        <StatusBadge label="建议" tone="warning" />
        {report.isDemoContext ? <DemoBadge /> : null}
        <Link
          href="/production/suggestions"
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "min-h-11",
          )}
        >
          建议引擎
        </Link>
        <Link
          href={`/production/roasts/${report.roastBatchId}`}
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "min-h-11",
          )}
        >
          批次详情
        </Link>
        <Button
          type="button"
          className="min-h-11"
          disabled={busy}
          onClick={() => void regenerate()}
        >
          {busy ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              生成中
            </>
          ) : (
            "重新生成并归档"
          )}
        </Button>
      </Toolbar>

      {error ? (
        <FormAlert tone="danger" title="生成失败">
          {error}
        </FormAlert>
      ) : null}

      <section className="flex flex-col gap-3 border-t border-border pt-5">
        <h2 className="text-sm font-medium text-foreground">数据质量诊断</h2>
        <p className="text-sm text-text-secondary">
          优先级最高：质量不合格时不给出操作幅度。
        </p>
        <ul className="space-y-1 text-sm text-text-secondary">
          {report.dataQuality.notes.length === 0 ? (
            <li>未发现额外质量备注。</li>
          ) : (
            report.dataQuality.notes.map((n) => <li key={n}>· {n}</li>)
          )}
        </ul>
        <p className="text-xs text-text-tertiary">
          样本门槛（试验性保守，非行业标准）：同机可比{" "}
          <MetricValue size="sm">{report.sampleGate.sameMachineCount}</MetricValue>{" "}
          / 杯测约{" "}
          <MetricValue size="sm">{report.sampleGate.cuppingSessionTotal}</MetricValue>{" "}
          / 去重后批次数{" "}
          <MetricValue size="sm">
            {report.sampleGate.independentBatchCount}
          </MetricValue>
          {report.sampleGate.passesL3
            ? " · 已达试验 L3 门槛（仍须人工确认；≠统计独立证明）"
            : " · 未达 L3，仅历史与假设"}
        </p>
        {report.evidenceLevel ? (
          <div className="rounded-lg border border-border bg-bg-subtle px-3 py-2 text-sm text-text-secondary">
            <p>
              证据等级（规则写入，非概率）：{" "}
              <span className="font-medium text-foreground">
                {report.evidenceLevel.level}
              </span>{" "}
              · {report.evidenceLevel.ruleVersion}
            </p>
            <ul className="mt-1 space-y-0.5 text-xs text-text-tertiary">
              {report.evidenceLevel.reasons.map((r) => (
                <li key={r}>· {r}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <p className="text-xs text-text-tertiary">
          AI 解释：未配置则明示失败；自主研究问题默认关闭；不发明焙参/配方/机台指令。
          {report.aiExplain?.requiresConfiguration
            ? " 当前需服务端 AI 配置后才可调用解释。"
            : null}
        </p>
      </section>

      <section className="flex flex-col gap-3 border-t border-border pt-5">
        <h2 className="text-sm font-medium text-foreground">同机历史批次</h2>
        {report.similarBatches.length === 0 ? (
          <EmptyState
            title="暂无同机可比历史"
            description="跨机批次不会进入推荐列表。"
          />
        ) : (
          <ul className="divide-y divide-border border border-border">
            {report.similarBatches.map((m) => (
              <li
                key={m.batchId}
                className="flex flex-col gap-1 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/production/suggestions/${m.batchId}`}
                      className="font-medium tabular-nums underline-offset-2 hover:underline"
                    >
                      {m.batchCode}
                    </Link>
                    <StatusBadge
                      label={COMPARABILITY_LABEL[m.comparability]}
                      tone={
                        m.comparability === "high"
                          ? "ok"
                          : m.comparability === "partial"
                            ? "warning"
                            : "danger"
                      }
                    />
                    {m.isDemo ? <DemoBadge /> : null}
                  </div>
                  <p className="mt-1 text-xs text-text-tertiary">
                    {m.reasons.slice(0, 3).join(" · ")}
                  </p>
                </div>
                <p className="text-sm tabular-nums text-text-secondary">
                  分 {m.score}
                  {m.meanCuppingTotal != null
                    ? ` · 杯测 ${m.meanCuppingTotal.toFixed(1)}`
                    : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {chartRows.length >= 2 ? (
        <section className="flex flex-col gap-3 border-t border-border pt-5">
          <h2 className="text-sm font-medium text-foreground">阶段占比观察</h2>
          <PhaseCompareChart rows={chartRows} />
        </section>
      ) : null}

      <section className="flex flex-col gap-4 border-t border-border pt-5">
        <h2 className="text-sm font-medium text-foreground">
          候选假设与实验建议
        </h2>
        <ul className="flex flex-col gap-4">
          {report.recommendations.map((rec, idx) => (
            <li
              key={`${rec.level}-${idx}-${rec.title}`}
              className="border border-border px-4 py-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  label={RECOMMENDATION_LEVEL_BADGE[rec.level]}
                  tone={recommendationLevelTone(rec.level)}
                />
                <span className="font-medium">{rec.title}</span>
              </div>
              <p className="mt-2 text-sm text-text-secondary">
                {rec.observation}
              </p>
              {rec.hypothesis ? (
                <p className="mt-2 text-sm">
                  <span className="text-text-secondary">假设：</span>
                  {rec.hypothesis}
                </p>
              ) : null}
              {rec.supportingEvidence.length > 0 ? (
                <div className="mt-3">
                  <p className="text-xs font-medium text-text-secondary">
                    支持证据
                  </p>
                  <ul className="mt-1 space-y-0.5 text-xs text-text-tertiary">
                    {rec.supportingEvidence.map((e) => (
                      <li key={`${e.kind}-${e.summary}`}>· {e.summary}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {rec.counterEvidence.length > 0 || rec.missingData.length > 0 ? (
                <div className="mt-3">
                  <p className="text-xs font-medium text-text-secondary">
                    反证 / 缺失
                  </p>
                  <ul className="mt-1 space-y-0.5 text-xs text-text-tertiary">
                    {rec.counterEvidence.map((e) => (
                      <li key={`c-${e.summary}`}>· {e.summary}</li>
                    ))}
                    {rec.missingData.map((m) => (
                      <li key={`m-${m}`}>· 缺失：{m}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {rec.proposedExperiment ? (
                <div className="mt-3 border border-dashed border-border bg-bg-subtle px-3 py-3 text-sm">
                  <p className="font-medium">实验设计（须确认 · 不自动执行）</p>
                  <p className="mt-1 text-text-secondary">
                    目标：{rec.proposedExperiment.objective}
                  </p>
                  <p className="mt-1 text-text-secondary">
                    单主变量：{rec.proposedExperiment.changeOnePrimaryVariable}
                  </p>
                  <p className="mt-1 text-xs text-text-tertiary">
                    保持不变：{rec.proposedExperiment.keepConstant.join("、")}
                  </p>
                  <p className="mt-1 text-xs text-text-tertiary">
                    停止条件：{rec.proposedExperiment.stopConditions.join("；")}
                  </p>
                  <Link
                    href={`/production/experiments/new?control=${rec.proposedExperiment.baselineBatchId}&treatment=${report.roastBatchId}`}
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" }),
                      "mt-3 min-h-11",
                    )}
                  >
                    去创建受控实验（人工）
                  </Link>
                </div>
              ) : null}
              {rec.risks.length > 0 ? (
                <p className="mt-2 text-xs text-text-tertiary">
                  风险：{rec.risks.join("；")}
                </p>
              ) : null}
              <p className="mt-2 text-[11px] text-text-tertiary">
                {rec.disclaimer}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

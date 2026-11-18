"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import type { ExperimentDetail } from "@/services/experiment-service";
import { Button, buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import {
  EXPERIMENT_STATUS_LABEL,
  experimentStatusTone,
} from "@/lib/experiment-labels";
import type { ExperimentStatus } from "@/domain/experiment";
import { cn } from "@/lib/utils";

export function ExperimentDetailView({
  initial,
}: {
  initial: ExperimentDetail;
}) {
  const [detail, setDetail] = useState(initial);
  const [summary, setSummary] = useState("");
  const [outcome, setOutcome] = useState("");
  const [counterexample, setCounterexample] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const completed = detail.experiment.status === "completed";

  async function onComplete() {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch(
        `/api/experiments/${detail.experiment.id}/complete`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            summary,
            outcome: outcome || null,
            counterexamples: counterexample.trim()
              ? [{ summary: counterexample.trim() }]
              : [],
          }),
        },
      );
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(
          explainDomainError(json.error?.code, json.error?.message) ||
            explainHttpFailure(res.status),
        );
        return;
      }
      setDetail(json.value);
    } catch {
      setError(explainHttpFailure(500));
    } finally {
      setBusy(false);
    }
  }

  async function onArchiveExperience() {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch("/api/experiences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ experimentId: detail.experiment.id }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(
          explainDomainError(json.error?.code, json.error?.message) ||
            explainHttpFailure(res.status),
        );
        return;
      }
      setInfo(
        `已归档经验（${json.value.status}），≠执行规则；须人工审核后才可晋升为知识。`,
      );
    } catch {
      setError(explainHttpFailure(500));
    } finally {
      setBusy(false);
    }
  }

  const description = [
    detail.experiment.code,
    detail.experiment.hypothesis
      ? `假设：${detail.experiment.hypothesis}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
      <Toolbar title={detail.experiment.title} description={description}>
        <StatusBadge
          label={
            EXPERIMENT_STATUS_LABEL[
              detail.experiment.status as ExperimentStatus
            ] ?? detail.experiment.status
          }
          tone={experimentStatusTone(
            detail.experiment.status as ExperimentStatus,
          )}
        />
        {detail.experiment.isDemo ? <DemoBadge /> : null}
        <Link
          href="/production/experiments"
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "min-h-11",
          )}
        >
          实验列表
        </Link>
        <Link
          href={`/production/roasts/${detail.experiment.controlRoastBatchId}`}
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "min-h-11 tabular-nums",
          )}
        >
          对照 {detail.controlBatchCode}
        </Link>
        <Link
          href={`/production/roasts/${detail.experiment.treatmentRoastBatchId}`}
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "min-h-11 tabular-nums",
          )}
        >
          实验 {detail.treatmentBatchCode}
        </Link>
      </Toolbar>

      {error ? (
        <FormAlert tone="danger" title="操作失败">
          {error}
        </FormAlert>
      ) : null}
      {info ? (
        <FormAlert tone="info" title="经验归档">
          {info}
        </FormAlert>
      ) : null}

      {(detail.batchLinks?.length ?? 0) > 0 ||
      (detail.confounders?.length ?? 0) > 0 ? (
        <section className="flex flex-col gap-2 border-b border-border pb-4">
          <h2 className="text-sm font-medium text-text-secondary">
            批次链接与混杂因素
          </h2>
          <ul className="text-sm text-text-secondary">
            {(detail.batchLinks ?? []).map((l) => (
              <li key={l.id}>
                · {l.role}：{l.batchCode}
              </li>
            ))}
            {(detail.confounders ?? []).map((c) => (
              <li key={c.id}>
                · 混杂：{c.name}
                {c.notes ? `（${c.notes}）` : ""}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="flex flex-col gap-2 border-b border-border pb-4">
        <h2 className="text-sm font-medium text-text-secondary">变量</h2>
        <ul className="divide-y divide-border border border-border">
          {detail.variables.map((v) => (
            <li
              key={v.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 text-sm"
            >
              <span className="flex flex-wrap items-center gap-2">
                {v.name}
                {v.isPrimary ? (
                  <StatusBadge label="主变量" tone="warning" />
                ) : null}
              </span>
              <span className="tabular-nums text-text-tertiary">
                {v.controlValue}
                {v.unit ? ` ${v.unit}` : ""} → {v.treatmentValue}
                {v.unit ? ` ${v.unit}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-text-secondary">结果</h2>
        {detail.results.length === 0 ? (
          <EmptyState
            title="尚未记录结果"
            description="完成后填写摘要；不做唯一病因断言。"
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {detail.results.map((r) => (
              <li
                key={r.id}
                className="border border-border px-3 py-3 text-sm"
              >
                <p>{r.summary}</p>
                {r.outcome ? (
                  <p className="mt-1 text-text-secondary">结局：{r.outcome}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {!completed ? (
          <div className="flex max-w-xl flex-col gap-3">
            <Field label="结果摘要">
              <Input
                className="min-h-11"
                value={summary}
                disabled={busy}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="对照/实验差异与杯测观察（不做唯一病因断言）"
              />
            </Field>
            <Field label="结局标签（可选）">
              <Input
                className="min-h-11"
                value={outcome}
                disabled={busy}
                onChange={(e) => setOutcome(e.target.value)}
                placeholder="如：支持假设 / 不支持 / 需复测"
              />
            </Field>
            <Field label="反例记录（可选）">
              <Input
                className="min-h-11"
                value={counterexample}
                disabled={busy}
                onChange={(e) => setCounterexample(e.target.value)}
                placeholder="失败/反例简述，供经验晋升审核"
              />
            </Field>
            <Button
              type="button"
              className="min-h-11 w-fit"
              disabled={busy || !summary.trim()}
              onClick={() => void onComplete()}
            >
              {busy ? <Loader2 className="animate-spin" /> : null}
              标记实验完成
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {(detail.counterexamples?.length ?? 0) > 0 ? (
              <ul className="text-sm text-text-secondary">
                {detail.counterexamples.map((c) => (
                  <li key={c.id}>· 反例：{c.summary}</li>
                ))}
              </ul>
            ) : null}
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-fit"
              disabled={busy}
              onClick={() => void onArchiveExperience()}
            >
              {busy ? <Loader2 className="animate-spin" /> : null}
              归档为经验（须人工审核，不改执行参数）
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import type { ExperimentDetail } from "@/services/experiment-service";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { DEMO_LABEL } from "@/data/demo";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import {
  EXPERIMENT_STATUS_LABEL,
  experimentStatusTone,
} from "@/lib/experiment-labels";
import type { ExperimentStatus } from "@/domain/experiment";

export function ExperimentDetailView({
  initial,
}: {
  initial: ExperimentDetail;
}) {
  const [detail, setDetail] = useState(initial);
  const [summary, setSummary] = useState("");
  const [outcome, setOutcome] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const completed = detail.experiment.status === "completed";

  async function onComplete() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/experiments/${detail.experiment.id}/complete`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            summary,
            outcome: outcome || null,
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

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link
          href="/production/experiments"
          className="text-muted-foreground hover:text-foreground"
        >
          ← 实验列表
        </Link>
        <Link
          href={`/production/roasts/${detail.experiment.controlRoastBatchId}`}
          className="text-muted-foreground hover:text-foreground"
        >
          对照 {detail.controlBatchCode}
        </Link>
        <Link
          href={`/production/roasts/${detail.experiment.treatmentRoastBatchId}`}
          className="text-muted-foreground hover:text-foreground"
        >
          实验 {detail.treatmentBatchCode}
        </Link>
      </div>

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-display text-3xl tracking-tight text-brand-ink">
            {detail.experiment.title}
          </h1>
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
          {detail.experiment.isDemo ? (
            <Badge
              variant="outline"
              className="border-warning/40 bg-warning/15 text-warning-foreground"
            >
              {DEMO_LABEL}
            </Badge>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">
          {detail.experiment.code}
          {detail.experiment.hypothesis
            ? ` · 假设：${detail.experiment.hypothesis}`
            : ""}
        </p>
      </header>

      {error ? (
        <FormAlert tone="danger" title="操作失败">
          {error}
        </FormAlert>
      ) : null}

      <section className="flex flex-col gap-2 border-b border-border pb-4">
        <h2 className="text-sm font-medium text-muted-foreground">变量</h2>
        <ul className="divide-y divide-border">
          {detail.variables.map((v) => (
            <li
              key={v.id}
              className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
            >
              <span>
                {v.name}
                {v.isPrimary ? (
                  <StatusBadge label="主变量" tone="warning" />
                ) : null}
              </span>
              <span className="tabular-nums text-muted-foreground">
                {v.controlValue}
                {v.unit ? ` ${v.unit}` : ""} → {v.treatmentValue}
                {v.unit ? ` ${v.unit}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">结果</h2>
        {detail.results.length === 0 ? (
          <p className="text-sm text-muted-foreground">尚未记录结果。</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {detail.results.map((r) => (
              <li
                key={r.id}
                className="rounded-lg border border-border px-3 py-3 text-sm"
              >
                <p>{r.summary}</p>
                {r.outcome ? (
                  <p className="mt-1 text-muted-foreground">结局：{r.outcome}</p>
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
        ) : null}
      </section>
    </div>
  );
}

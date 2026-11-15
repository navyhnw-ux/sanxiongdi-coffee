"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import type { CuppingQualityDecision } from "@/domain/cupping";
import type { CuppingSessionDetail } from "@/services/cupping-service";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { StatusBadge } from "@/components/ui/status-badge";
import { MetricValue } from "@/components/ui/metric";
import { DEMO_LABEL } from "@/data/demo";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import {
  QUALITY_DECISION_LABEL,
  QUALITY_STATUS_LABEL,
  SESSION_STATUS_LABEL,
  decisionOptions,
} from "./cupping-labels";

export function CuppingSessionWorkspace({
  initial,
}: {
  initial: CuppingSessionDetail;
}) {
  const [detail, setDetail] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cupperName, setCupperName] = useState(initial.session.cupperName ?? "");
  const [roastDays, setRoastDays] = useState(
    initial.session.roastDays != null ? String(initial.session.roastDays) : "3",
  );
  const [brewNotes, setBrewNotes] = useState(initial.session.brewNotes ?? "");
  const [scores, setScores] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const a of initial.template.attributes) {
      const found = initial.scores.find((s) => s.attributeKey === a.key);
      map[a.key] = found ? String(found.score) : "";
    }
    return map;
  });
  const [defectLabel, setDefectLabel] = useState(
    initial.observations.find((o) => o.kind === "defect")?.label ?? "",
  );
  const [defectNote, setDefectNote] = useState(
    initial.observations.find((o) => o.kind === "defect")?.note ?? "",
  );
  const [decision, setDecision] =
    useState<CuppingQualityDecision>("keep_pending");
  const [confirmQuality, setConfirmQuality] = useState(false);

  const submitted = detail.session.status === "submitted";
  const totalPreview = useMemo(() => {
    let sum = 0;
    let n = 0;
    for (const a of detail.template.attributes) {
      const raw = scores[a.key];
      if (raw === "" || raw == null) continue;
      const v = Number(raw);
      if (!Number.isFinite(v)) continue;
      sum += v;
      n += 1;
    }
    return n === 0 ? null : sum;
  }, [detail.template.attributes, scores]);

  async function saveDraft() {
    setBusy(true);
    setError(null);
    try {
      const payloadScores = detail.template.attributes
        .map((a) => ({
          attributeKey: a.key,
          score: Number(scores[a.key]),
        }))
        .filter((s) => scores[s.attributeKey] !== "" && Number.isFinite(s.score));

      const res = await fetch(`/api/cupping-sessions/${detail.session.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cupperName: cupperName || null,
          roastDays: roastDays === "" ? null : Number(roastDays),
          brewNotes: brewNotes || null,
          scores: payloadScores,
          observations: defectLabel.trim()
            ? [
                {
                  kind: "defect",
                  label: defectLabel.trim(),
                  note: defectNote || null,
                },
              ]
            : [],
        }),
      });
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

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/cupping-sessions/${detail.session.id}/submit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            qualityDecision: decision,
            confirmInventoryQualityChange: confirmQuality,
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
      <header className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Link
              href="/production/cupping"
              className="text-muted-foreground hover:text-foreground"
            >
              ← 杯测列表
            </Link>
            <Link
              href={`/production/roasts/${detail.session.roastBatchId}`}
              className="text-muted-foreground hover:text-foreground"
            >
              批次 {detail.roastBatchCode}
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-3xl tracking-tight text-brand-ink">
              杯测 · {detail.roastedLotCode}
            </h1>
            <StatusBadge label={SESSION_STATUS_LABEL[detail.session.status] ?? detail.session.status} />
            <StatusBadge
              label={QUALITY_STATUS_LABEL[detail.roastedQualityStatus]}
            />
          </div>
          <p className="max-w-2xl text-sm text-muted-foreground">
            先记录观察再评分；缺陷标签不自动推断唯一病因。提交质量结论时，若要改写熟豆质量状态须显式确认。
          </p>
          {detail.session.isDemo || detail.template.isDemo ? (
            <Badge
              variant="outline"
              className="w-fit border-warning/40 bg-warning/15 text-warning-foreground"
            >
              {DEMO_LABEL}可标注 · 模板 {detail.template.templateName} @
              {detail.template.versionLabel}
            </Badge>
          ) : (
            <p className="text-xs text-muted-foreground">
              模板 {detail.template.templateName} @
              {detail.template.versionLabel}
            </p>
          )}
        </div>
      </header>

      {error ? (
        <FormAlert tone="danger" title="杯测未完成">
          {error}
        </FormAlert>
      ) : null}

      <section className="grid gap-4 border-b border-border pb-4 md:grid-cols-3">
        <Field label="评分者">
          <Input
            className="min-h-11"
            value={cupperName}
            disabled={submitted || busy}
            onChange={(e) => setCupperName(e.target.value)}
            placeholder="姓名或代号"
          />
        </Field>
        <Field label="烘焙后天数">
          <Input
            className="min-h-11 tabular-nums"
            inputMode="decimal"
            value={roastDays}
            disabled={submitted || busy}
            onChange={(e) => setRoastDays(e.target.value)}
          />
        </Field>
        <Field label="冲煮 / 杯测条件">
          <Input
            className="min-h-11"
            value={brewNotes}
            disabled={submitted || busy}
            onChange={(e) => setBrewNotes(e.target.value)}
            placeholder="研磨度、水温、比例…"
          />
        </Field>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-3">
          <h2 className="text-sm font-medium text-muted-foreground">评分</h2>
          <p className="text-sm text-muted-foreground">
            合计{" "}
            <MetricValue>
              {totalPreview == null ? "—" : totalPreview.toFixed(2)}
            </MetricValue>
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {detail.template.attributes.map((a) => (
            <Field key={a.key} label={a.labelZh}>
              <Input
                className="min-h-11 tabular-nums"
                inputMode="decimal"
                disabled={submitted || busy}
                value={scores[a.key] ?? ""}
                onChange={(e) =>
                  setScores((prev) => ({ ...prev, [a.key]: e.target.value }))
                }
                placeholder={`${a.min}–${a.max}`}
              />
            </Field>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3 border-t border-border pt-4">
        <h2 className="text-sm font-medium text-muted-foreground">
          观察 / 缺陷标签
        </h2>
        <p className="text-xs text-muted-foreground">
          仅作观察记录，不自动等价为某种曲线病因。
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="标签">
            <Input
              className="min-h-11"
              disabled={submitted || busy}
              value={defectLabel}
              onChange={(e) => setDefectLabel(e.target.value)}
              placeholder="如：草本、空、闷"
            />
          </Field>
          <Field label="备注">
            <Input
              className="min-h-11"
              disabled={submitted || busy}
              value={defectNote}
              onChange={(e) => setDefectNote(e.target.value)}
            />
          </Field>
        </div>
      </section>

      {!submitted ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="min-h-11"
            disabled={busy}
            onClick={() => void saveDraft()}
          >
            {busy ? <Loader2 className="animate-spin" /> : null}
            保存评分
          </Button>
        </div>
      ) : null}

      <section className="flex flex-col gap-3 border-t border-border pt-4">
        <h2 className="text-sm font-medium text-muted-foreground">
          质量结论与库存联动
        </h2>
        {submitted ? (
          <div className="flex flex-col gap-2 text-sm">
            <p>
              结论：
              <StatusBadge
                label={
                  detail.session.qualityDecision
                    ? QUALITY_DECISION_LABEL[detail.session.qualityDecision]
                    : "—"
                }
              />
            </p>
            <p className="text-muted-foreground">
              {detail.session.qualityApplied
                ? `已将熟豆质量 ${detail.session.previousQualityStatus ? QUALITY_STATUS_LABEL[detail.session.previousQualityStatus] : "—"} → ${detail.session.appliedQualityStatus ? QUALITY_STATUS_LABEL[detail.session.appliedQualityStatus] : "—"}`
                : "未改写熟豆质量状态（仅记录结论）"}
            </p>
          </div>
        ) : (
          <>
            <Field label="质量结论">
              <NativeSelect
                className="min-h-11"
                value={decision}
                disabled={busy}
                onChange={(e) =>
                  setDecision(e.target.value as CuppingQualityDecision)
                }
              >
                {decisionOptions().map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <label className="inline-flex min-h-11 items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-3"
                checked={confirmQuality}
                disabled={busy}
                onChange={(e) => setConfirmQuality(e.target.checked)}
              />
              <span>
                确认改写熟豆批次质量状态（未勾选时，若结论需要变更状态将被拒绝；「保持待检」可不勾选）
              </span>
            </label>
            <Button
              type="button"
              className="min-h-11 w-fit"
              disabled={busy || detail.scores.length === 0}
              onClick={() => void submit()}
            >
              {busy ? <Loader2 className="animate-spin" /> : null}
              提交杯测
            </Button>
          </>
        )}
      </section>
    </div>
  );
}

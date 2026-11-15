"use client";

import { useMemo, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import type { CurveAnalysisRun } from "@/services/curve-service";
import type { RoastBatch } from "@/domain/catalog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { MetricValue } from "@/components/ui/metric";
import { NativeSelect } from "@/components/ui/native-select";
import { StatusBadge } from "@/components/ui/status-badge";
import { CurveChart } from "@/components/curve/curve-chart";
import { DEMO_LABEL } from "@/data/demo";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import { formatWeightGrams } from "@/lib/format";
import { DEFAULT_ROR_CONFIG } from "@/domain/ror";

const QUALITY_LABEL: Record<string, string> = {
  good: "良好",
  gaps: "缺口",
  probe_suspect: "探针异常",
  events_pending: "事件待确认",
  poor: "较差",
};

function formatDuration(seconds: number | null | undefined) {
  if (seconds == null) return "—";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function CurveWorkspace({
  batch,
  initialRun,
}: {
  batch: RoastBatch;
  initialRun: CurveAnalysisRun | null;
}) {
  const [run, setRun] = useState(initialRun);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showBt, setShowBt] = useState(true);
  const [showEt, setShowEt] = useState(true);
  const [showRor, setShowRor] = useState(true);
  const [windowSeconds, setWindowSeconds] = useState(
    String(initialRun?.rorConfig.windowSeconds ?? DEFAULT_ROR_CONFIG.windowSeconds),
  );
  const [previewNote, setPreviewNote] = useState<string | null>(null);

  const events = useMemo(
    () => run?.importedEvents ?? [],
    [run],
  );

  async function onFileSelected(file: File | null) {
    if (!file) return;
    setError(null);
    setPreviewNote(null);
    setBusy(true);
    try {
      const isExcel = /\.xls[x]?$/i.test(file.name);
      const rorConfig = {
        ...DEFAULT_ROR_CONFIG,
        windowSeconds: Number(windowSeconds) || 30,
      };
      const isDemo =
        file.name.includes("demo") ||
        file.name.includes("fixture") ||
        file.name.includes("cropster-demo");

      if (isExcel) {
        setPreviewNote(
          "识别为 Excel：按 Cropster 风格表名解析（Bean/Exhaust temperature）。非真实账号导出请标演示。",
        );
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = "";
        for (let i = 0; i < bytes.length; i += 1) {
          binary += String.fromCharCode(bytes[i]!);
        }
        const importRes = await fetch(
          `/api/roast-batches/${batch.id}/curve/import`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              filename: file.name,
              base64: btoa(binary),
              contentType: file.type || "application/vnd.ms-excel",
              format: "cropster",
              isDemo,
              rorConfig,
            }),
          },
        );
        const importJson = await importRes.json();
        if (!importRes.ok || !importJson.ok) {
          setError(
            importRes.status >= 500
              ? explainHttpFailure(importRes.status, importJson.error?.message)
              : explainDomainError(
                  importJson.error?.code,
                  importJson.error?.message,
                ),
          );
          return;
        }
        setRun(importJson.value.run as CurveAnalysisRun);
        return;
      }

      const text = await file.text();
      const previewRes = await fetch(
        `/api/roast-batches/${batch.id}/curve/preview`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        },
      );
      const previewJson = await previewRes.json();
      if (!previewRes.ok || !previewJson.ok) {
        setError(
          explainDomainError(
            previewJson.error?.code,
            previewJson.error?.message,
          ),
        );
        return;
      }

      setPreviewNote(
        previewJson.value.artisanDetected
          ? "已识别 Artisan CSV；将按 Time2/BT/ET 导入并保留原文件。"
          : "未识别为 Artisan。也可上传 Cropster .xls/.xlsx。",
      );

      if (!previewJson.value.artisanDetected) {
        setError(
          "文本导入仅自动支持 Artisan CSV；Excel 请使用 Cropster .xls/.xlsx。",
        );
        return;
      }

      const importRes = await fetch(
        `/api/roast-batches/${batch.id}/curve/import`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filename: file.name,
            text,
            contentType: file.type || "text/csv",
            isDemo,
            rorConfig,
          }),
        },
      );
      const importJson = await importRes.json();
      if (!importRes.ok || !importJson.ok) {
        setError(
          importRes.status >= 500
            ? explainHttpFailure(importRes.status, importJson.error?.message)
            : explainDomainError(
                importJson.error?.code,
                importJson.error?.message,
              ),
        );
        return;
      }
      setRun(importJson.value.run as CurveAnalysisRun);
    } catch {
      setError(explainHttpFailure(500));
    } finally {
      setBusy(false);
    }
  }

  async function loadDemoFixture() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/curve-fixtures/artisan-demo");
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(explainDomainError(json.error?.code, json.error?.message));
        return;
      }
      const importRes = await fetch(
        `/api/roast-batches/${batch.id}/curve/import`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filename: json.value.filename,
            text: json.value.text,
            isDemo: true,
            rorConfig: {
              ...DEFAULT_ROR_CONFIG,
              windowSeconds: Number(windowSeconds) || 30,
            },
          }),
        },
      );
      const importJson = await importRes.json();
      if (!importRes.ok || !importJson.ok) {
        setError(
          explainDomainError(
            importJson.error?.code,
            importJson.error?.message,
          ),
        );
        return;
      }
      setRun(importJson.value.run as CurveAnalysisRun);
      setPreviewNote("已加载标注为「演示数据」的 Artisan fixture。");
    } catch {
      setError(explainHttpFailure(500));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl tracking-tight text-brand-ink tabular-nums md:text-3xl">
              曲线 · {batch.batchCode}
            </h1>
            {run ? (
              <StatusBadge
                label={QUALITY_LABEL[run.qualityReport.qualityLabel] ?? "质量"}
                tone={
                  run.qualityReport.qualityLabel === "good"
                    ? "ok"
                    : run.qualityReport.qualityLabel === "poor"
                      ? "danger"
                      : "warning"
                }
              />
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            原始文件原样保存；RoR 默认局部回归（窗口可调）。解析成功 ≠ 数据质量合格。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm">
            <Upload className="size-4" aria-hidden />
            <span>{busy ? "处理中…" : "上传 CSV / Cropster Excel"}</span>
            <input
              type="file"
              accept=".csv,.tsv,.txt,.xls,.xlsx,text/csv,text/tab-separated-values,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              disabled={busy}
              onChange={(e) => void onFileSelected(e.target.files?.[0] ?? null)}
            />
          </label>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={busy}
            onClick={() => void loadDemoFixture()}
          >
            {busy ? <Loader2 className="animate-spin" /> : null}
            加载演示 Fixture
          </Button>
        </div>
      </header>

      {error ? (
        <FormAlert tone="danger" title="曲线导入未完成">
          {error}
        </FormAlert>
      ) : null}
      {previewNote ? (
        <FormAlert tone="info" title="导入提示">
          {previewNote}
        </FormAlert>
      ) : null}

      {!run ? (
        <div className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          尚未导入曲线。可上传 Artisan CSV，或加载标注为「{DEMO_LABEL}」的样本。
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className="border-warning/40 bg-warning/15 text-warning-foreground"
            >
              {DEMO_LABEL}可标注 · parser {run.parserName}@{run.parserVersion}
            </Badge>
            <span className="text-xs text-muted-foreground tabular-nums">
              样本 {run.samples.length} · 中位采样{" "}
              {run.qualityReport.samplingIntervalMedianSeconds ?? "—"} s
            </span>
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_240px]">
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <label className="inline-flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={showBt}
                    onChange={(e) => setShowBt(e.target.checked)}
                  />
                  BT
                </label>
                <label className="inline-flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={showEt}
                    onChange={(e) => setShowEt(e.target.checked)}
                  />
                  ET
                </label>
                <label className="inline-flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={showRor}
                    onChange={(e) => setShowRor(e.target.checked)}
                  />
                  RoR
                </label>
                <Field label="RoR 窗口（秒）" className="w-36">
                  <NativeSelect
                    value={windowSeconds}
                    className="min-h-11"
                    onChange={(e) => setWindowSeconds(e.target.value)}
                  >
                    <option value="20">20</option>
                    <option value="30">30</option>
                    <option value="45">45</option>
                  </NativeSelect>
                </Field>
                <span className="text-xs text-muted-foreground">
                  算法 {run.rorConfig.algorithmVersion} ·{" "}
                  {run.rorConfig.mode === "offline_centered"
                    ? "离线居中"
                    : "实时因果"}
                </span>
              </div>

              <CurveChart
                samples={run.samples}
                rorPoints={run.rorPoints}
                events={events}
                showBt={showBt}
                showEt={showEt}
                showRor={showRor}
              />
            </div>

            <aside className="flex flex-col gap-4 text-sm">
              <section className="flex flex-col gap-2 border-b border-border pb-3">
                <h2 className="text-xs font-medium text-muted-foreground">
                  批次摘要
                </h2>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">计划投豆</span>
                  <MetricValue className="text-sm">
                    {batch.plannedInputGrams != null
                      ? formatWeightGrams(batch.plannedInputGrams)
                      : "—"}
                  </MetricValue>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">实际投豆</span>
                  <MetricValue className="text-sm">
                    {batch.actualInputGrams != null
                      ? formatWeightGrams(batch.actualInputGrams)
                      : "—"}
                  </MetricValue>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">下豆</span>
                  <MetricValue className="text-sm">
                    {batch.dropOutputGrams != null
                      ? formatWeightGrams(batch.dropOutputGrams)
                      : "—"}
                  </MetricValue>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">总时长</span>
                  <span className="tabular-nums">
                    {formatDuration(run.phaseMetrics?.totalSeconds)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">DTR</span>
                  <span className="tabular-nums">
                    {run.phaseMetrics?.dtrPercent != null
                      ? `${run.phaseMetrics.dtrPercent.toFixed(1)}%`
                      : "—"}
                  </span>
                </div>
              </section>

              <section className="flex flex-col gap-2 border-b border-border pb-3">
                <h2 className="text-xs font-medium text-muted-foreground">
                  事件
                </h2>
                {events.length === 0 ? (
                  <p className="text-muted-foreground">无导入事件</p>
                ) : (
                  <ul className="space-y-1">
                    {events.map((ev) => (
                      <li
                        key={`${ev.type}-${ev.tSeconds}`}
                        className="flex justify-between gap-2 tabular-nums"
                      >
                        <span>{ev.type.toUpperCase()}</span>
                        <span>{formatDuration(ev.tSeconds)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {run.candidateEvents.length > 0 ? (
                  <p className="text-xs text-warning-foreground">
                    候选 TP @ {formatDuration(run.candidateEvents[0]?.tSeconds)}{" "}
                    （算法建议，未覆盖人工确认）
                  </p>
                ) : null}
              </section>

              <section className="flex flex-col gap-1">
                <h2 className="text-xs font-medium text-muted-foreground">
                  数据质量
                </h2>
                <p>
                  {QUALITY_LABEL[run.qualityReport.qualityLabel] ?? "—"} · 标记{" "}
                  <span className="tabular-nums">
                    {run.qualityReport.flaggedSampleCount}
                  </span>{" "}
                  /{" "}
                  <span className="tabular-nums">
                    {run.qualityReport.validSampleCount}
                  </span>
                </p>
                {run.qualityReport.notes.map((n) => (
                  <p key={n} className="text-xs text-muted-foreground">
                    {n}
                  </p>
                ))}
                {run.qualityReport.excludedRowCount > 0 ? (
                  <p className="text-xs text-muted-foreground">
                    排除行 {run.qualityReport.excludedRowCount}：
                    {Object.entries(run.qualityReport.exclusionReasons)
                      .map(([k, v]) => `${k}=${v}`)
                      .join(", ")}
                  </p>
                ) : null}
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

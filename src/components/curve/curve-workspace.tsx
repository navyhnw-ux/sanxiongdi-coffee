"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, Upload } from "lucide-react";
import type { CurveAnalysisRun } from "@/services/curve-service";
import type { RoastBatch } from "@/domain/catalog";
import { Button } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { EventBar } from "@/components/ui/event-bar";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { NativeSelect } from "@/components/ui/native-select";
import { Num } from "@/components/ui/number";
import { StatusChip } from "@/components/ui/status-chip";
import { CurveChart } from "@/components/curve/curve-chart";
import { DEMO_LABEL } from "@/data/demo";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import { formatWeightGrams } from "@/lib/format";
import { DEFAULT_ROR_CONFIG } from "@/domain/ror";
import { cn } from "@/lib/utils";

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

const EVENT_BUTTONS = [
  { id: "charge", label: "入豆" },
  { id: "yellow", label: "转黄" },
  { id: "fcs", label: "一爆" },
  { id: "scs", label: "二爆" },
  { id: "drop", label: "出豆" },
];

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
  const [markedEvent, setMarkedEvent] = useState<string | null>(null);

  const events = useMemo(() => run?.importedEvents ?? [], [run]);

  const lastSample = run?.samples[run.samples.length - 1];
  const lastRor = run?.rorPoints[run.rorPoints.length - 1];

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
      setPreviewNote(`已加载标注为「${DEMO_LABEL}」的 Artisan fixture。`);
    } catch {
      setError(explainHttpFailure(500));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <nav aria-label="面包屑" className="text-xs text-text-tertiary">
        <ol className="flex flex-wrap items-center gap-1">
          <li>
            <Link href="/production/roasts" className="hover:text-foreground">
              烘焙批次
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li>
            <Link
              href={`/production/roasts/${batch.id}`}
              className="font-mono-id hover:text-foreground"
            >
              {batch.batchCode}
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li className="text-text-secondary">曲线</li>
        </ol>
      </nav>

      <header className="flex flex-col gap-3 border-b border-border pb-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-foreground md:text-[22px]">
              曲线 ·{" "}
              <span className="font-mono-id font-num">{batch.batchCode}</span>
            </h1>
            {run ? (
              <StatusChip
                label={QUALITY_LABEL[run.qualityReport.qualityLabel] ?? "质量"}
                tone={
                  run.qualityReport.qualityLabel === "good"
                    ? "pass"
                    : run.qualityReport.qualityLabel === "poor"
                      ? "hold"
                      : "warn"
                }
              />
            ) : null}
            <DemoBadge />
          </div>
          <p className="text-sm text-text-secondary">
            图表优先；读数条固定显示 BT / ET / RoR / 时长 / DTR。事件按钮仅记录台账，不下发控制。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-bg-elevated px-3 text-sm">
            <Upload className="size-4" aria-hidden />
            <span>{busy ? "处理中…" : "上传曲线"}</span>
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
            className="min-h-11 rounded-md"
            disabled={busy}
            onClick={() => void loadDemoFixture()}
          >
            {busy ? <Loader2 className="animate-spin" /> : null}
            加载演示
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
        <EmptyState
          title="尚未导入曲线"
          description={`可上传 Artisan CSV / Cropster Excel，或加载标注为「${DEMO_LABEL}」的样本。`}
          action={
            <Button
              type="button"
              className="min-h-11 rounded-md"
              disabled={busy}
              onClick={() => void loadDemoFixture()}
            >
              加载演示 Fixture
            </Button>
          }
        />
      ) : (
        <>
          {/* Sticky readout strip — Cropster RI bottom-right measurements */}
          <div className="sticky top-14 z-10 border border-border bg-bg-elevated px-3 py-2.5 md:top-[3.25rem]">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <Readout
                label="BT"
                value={
                  lastSample?.btC != null
                    ? `${lastSample.btC.toFixed(1)}°`
                    : "—"
                }
                accent="bt"
              />
              <Readout
                label="ET"
                value={
                  lastSample?.etC != null
                    ? `${lastSample.etC.toFixed(1)}°`
                    : "—"
                }
                accent="et"
              />
              <Readout
                label="RoR"
                value={
                  lastRor?.valueCPerMin != null
                    ? `${lastRor.valueCPerMin.toFixed(1)}/m`
                    : "—"
                }
                accent="ror"
              />
              <Readout
                label="时长"
                value={formatDuration(run.phaseMetrics?.totalSeconds)}
              />
              <Readout
                label="DTR"
                value={
                  run.phaseMetrics?.dtrPercent != null
                    ? `${run.phaseMetrics.dtrPercent.toFixed(1)}%`
                    : "—"
                }
                className="col-span-2 sm:col-span-1"
              />
            </dl>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="inline-flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={showBt}
                onChange={(e) => setShowBt(e.target.checked)}
              />
              <span className="text-curve-bt">BT</span>
            </label>
            <label className="inline-flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={showEt}
                onChange={(e) => setShowEt(e.target.checked)}
              />
              <span className="text-curve-et">ET</span>
            </label>
            <label className="inline-flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={showRor}
                onChange={(e) => setShowRor(e.target.checked)}
              />
              <span className="text-curve-ror">RoR</span>
            </label>
            <Field label="RoR 窗口（秒）" className="w-36">
              <NativeSelect
                value={windowSeconds}
                className="min-h-11 rounded-md"
                onChange={(e) => setWindowSeconds(e.target.value)}
              >
                <option value="20">20</option>
                <option value="30">30</option>
                <option value="45">45</option>
              </NativeSelect>
            </Field>
            <span className="text-xs text-text-tertiary">
              parser {run.parserName}@{run.parserVersion} · 样本{" "}
              <Num size="sm">{run.samples.length}</Num>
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

          <EventBar
            items={EVENT_BUTTONS.map((b) => ({
              ...b,
              active: markedEvent === b.id || events.some((e) => e.type === b.id),
            }))}
            onSelect={(id) => setMarkedEvent(id)}
          />
          <p className="text-xs text-text-tertiary">
            事件按钮用于台账标记（≥44px）；不会向烘豆机发送控制指令。
          </p>

          <div className="grid gap-4 border-t border-border pt-4 md:grid-cols-3">
            <section className="space-y-2 text-sm">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">
                批次摘要
              </h2>
              <MetaRow
                label="计划投豆"
                value={
                  batch.plannedInputGrams != null
                    ? formatWeightGrams(batch.plannedInputGrams)
                    : "—"
                }
              />
              <MetaRow
                label="实际投豆"
                value={
                  batch.actualInputGrams != null
                    ? formatWeightGrams(batch.actualInputGrams)
                    : "—"
                }
              />
              <MetaRow
                label="下豆"
                value={
                  batch.dropOutputGrams != null
                    ? formatWeightGrams(batch.dropOutputGrams)
                    : "—"
                }
              />
            </section>
            <section className="space-y-2 text-sm">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">
                导入事件
              </h2>
              {events.length === 0 ? (
                <p className="text-text-secondary">无导入事件</p>
              ) : (
                <ul className="space-y-1">
                  {events.map((ev) => (
                    <li
                      key={`${ev.type}-${ev.tSeconds}`}
                      className="flex justify-between gap-2 font-num tabular-nums"
                    >
                      <span className="text-text-secondary">
                        {ev.type.toUpperCase()}
                      </span>
                      <span>{formatDuration(ev.tSeconds)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="space-y-2 text-sm">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">
                数据质量
              </h2>
              <p>
                {QUALITY_LABEL[run.qualityReport.qualityLabel] ?? "—"} · 标记{" "}
                <Num size="sm">{run.qualityReport.flaggedSampleCount}</Num> /{" "}
                <Num size="sm">{run.qualityReport.validSampleCount}</Num>
              </p>
              {run.qualityReport.notes.map((n) => (
                <p key={n} className="text-xs text-text-tertiary">
                  {n}
                </p>
              ))}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function Readout({
  label,
  value,
  accent,
  className,
}: {
  label: string;
  value: string;
  accent?: "bt" | "et" | "ror";
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt
        className={cn(
          "text-[11px] font-semibold uppercase tracking-wide text-text-tertiary",
          accent === "bt" && "text-curve-bt",
          accent === "et" && "text-curve-et",
          accent === "ror" && "text-curve-ror",
        )}
      >
        {label}
      </dt>
      <dd className="mt-0.5">
        <Num size="metric" className="text-foreground">
          {value}
        </Num>
      </dd>
    </div>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2">
      <span className="text-text-secondary">{label}</span>
      <span className="font-num tabular-nums text-foreground">{value}</span>
    </div>
  );
}

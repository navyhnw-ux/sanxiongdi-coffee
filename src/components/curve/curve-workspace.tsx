"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, MoreHorizontal, Upload } from "lucide-react";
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);

  const events = useMemo(() => run?.importedEvents ?? [], [run]);
  const lastSample = run?.samples[run.samples.length - 1];
  const lastRor = useMemo(() => {
    if (!run?.rorPoints?.length) return null;
    for (let i = run.rorPoints.length - 1; i >= 0; i -= 1) {
      const p = run.rorPoints[i]!;
      if (p.valueCPerMin != null && Number.isFinite(p.valueCPerMin)) return p;
    }
    return run.rorPoints[run.rorPoints.length - 1] ?? null;
  }, [run]);

  async function onFileSelected(file: File | null) {
    if (!file) return;
    setError(null);
    setPreviewNote(null);
    setBusy(true);
    setMenuOpen(false);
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
        setPreviewNote("已按 Cropster Excel 表名解析温度列。");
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

      if (!previewJson.value.artisanDetected) {
        setError("无法识别为 Artisan CSV；Excel 请上传 Cropster .xls/.xlsx。");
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
    setMenuOpen(false);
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
      setPreviewNote(`已加载「${DEMO_LABEL}」样本。`);
    } catch {
      setError(explainHttpFailure(500));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-3">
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

      <header className="flex items-start justify-between gap-3 border-b border-border pb-3">
        <div className="min-w-0 space-y-1">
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
        </div>

        {/* Desktop actions */}
        <div className="hidden flex-wrap gap-2 md:flex">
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

        {/* Mobile overflow menu */}
        <div className="relative md:hidden">
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-md border border-border bg-bg-elevated"
            aria-label="更多操作"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <MoreHorizontal className="size-5" />
          </button>
          {menuOpen ? (
            <div
              role="menu"
              className="absolute right-0 z-20 mt-1 min-w-[10rem] rounded-md border border-border bg-bg-elevated py-1 shadow-lg"
            >
              <label className="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm hover:bg-bg-subtle">
                <Upload className="size-4" aria-hidden />
                上传曲线
                <input
                  type="file"
                  accept=".csv,.tsv,.txt,.xls,.xlsx"
                  className="sr-only"
                  disabled={busy}
                  onChange={(e) =>
                    void onFileSelected(e.target.files?.[0] ?? null)
                  }
                />
              </label>
              <button
                type="button"
                role="menuitem"
                className="flex min-h-11 w-full items-center px-3 text-left text-sm hover:bg-bg-subtle"
                disabled={busy}
                onClick={() => void loadDemoFixture()}
              >
                加载演示
              </button>
            </div>
          ) : null}
        </div>
      </header>

      {error ? (
        <FormAlert tone="danger" title="曲线导入未完成">
          {error}
        </FormAlert>
      ) : null}
      {previewNote ? (
        <FormAlert tone="info" title="提示">
          {previewNote}
        </FormAlert>
      ) : null}

      {!run ? (
        <EmptyState
          title="尚未导入曲线"
          description={`上传 Artisan CSV / Cropster Excel，或加载「${DEMO_LABEL}」样本。`}
          action={
            <Button
              type="button"
              className="min-h-11 rounded-md"
              disabled={busy}
              onClick={() => void loadDemoFixture()}
            >
              加载演示
            </Button>
          }
        />
      ) : (
        <>
          {/* Compact sticky readout — single row on mobile */}
          <div className="sticky top-14 z-10 border border-border bg-bg-elevated md:top-[3.25rem]">
            <dl className="flex gap-4 overflow-x-auto px-3 py-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:grid md:grid-cols-5 md:gap-3 md:overflow-visible md:py-2.5">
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
              />
            </dl>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="inline-flex min-h-10 items-center gap-2">
              <input
                type="checkbox"
                checked={showBt}
                onChange={(e) => setShowBt(e.target.checked)}
              />
              <span className="text-curve-bt">BT</span>
            </label>
            <label className="inline-flex min-h-10 items-center gap-2">
              <input
                type="checkbox"
                checked={showEt}
                onChange={(e) => setShowEt(e.target.checked)}
              />
              <span className="text-curve-et">ET</span>
            </label>
            <label className="inline-flex min-h-10 items-center gap-2">
              <input
                type="checkbox"
                checked={showRor}
                onChange={(e) => setShowRor(e.target.checked)}
              />
              <span className="text-curve-ror">RoR</span>
            </label>
            <Field label="RoR 窗口" className="w-28">
              <NativeSelect
                value={windowSeconds}
                className="min-h-10 rounded-md"
                onChange={(e) => setWindowSeconds(e.target.value)}
              >
                <option value="20">20s</option>
                <option value="30">30s</option>
                <option value="45">45s</option>
              </NativeSelect>
            </Field>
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

          <details
            className="border border-border bg-bg-subtle px-3 py-2 text-sm"
            open={sourceOpen}
            onToggle={(e) => setSourceOpen((e.target as HTMLDetailsElement).open)}
          >
            <summary className="cursor-pointer select-none font-medium text-foreground">
              数据来源
            </summary>
            <div className="mt-2 space-y-1 text-xs text-text-secondary">
              <p>
                解析器 {run.parserName}@{run.parserVersion} · 样本{" "}
                <Num size="sm">{run.samples.length}</Num>
              </p>
              <p>
                RoR 算法 {run.rorConfig.algorithmVersion} · 窗口{" "}
                {run.rorConfig.windowSeconds}s
              </p>
              <p>
                质量：{QUALITY_LABEL[run.qualityReport.qualityLabel] ?? "—"} ·
                标记 {run.qualityReport.flaggedSampleCount}/
                {run.qualityReport.validSampleCount}
              </p>
            </div>
          </details>

          <div className="grid gap-4 border-t border-border pt-4 md:grid-cols-2">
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
}: {
  label: string;
  value: string;
  accent?: "bt" | "et" | "ror";
}) {
  return (
    <div className="min-w-[4.5rem] shrink-0 md:min-w-0">
      <dt
        className={cn(
          "text-[10px] font-semibold uppercase tracking-wide text-text-tertiary md:text-[11px]",
          accent === "bt" && "text-curve-bt",
          accent === "et" && "text-curve-et",
          accent === "ror" && "text-curve-ror",
        )}
      >
        {label}
      </dt>
      <dd className="mt-0.5">
        <Num
          size="lg"
          className="text-[22px] font-medium leading-none text-foreground md:text-[28px] lg:text-[32px]"
        >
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

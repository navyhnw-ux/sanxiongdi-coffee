"use client";

import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/form-alert";
import { MetricValue } from "@/components/ui/metric";
import { StatusChip } from "@/components/ui/status-chip";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import {
  QUALITY_DECISION_LABEL,
  QUALITY_STATUS_LABEL,
} from "./cupping-labels";
import { ROAST_STATUS_LABEL, roastStatusTone } from "@/lib/roast-labels";
import { cn } from "@/lib/utils";
import type { BatchCompareRow } from "@/services/cupping-service";
import type { CuppingQualityDecision } from "@/domain/cupping";
import type { RoastBatchStatus } from "@/domain/roast-batch";
import type { QualityStatus } from "@/domain/types";

type BatchOption = {
  id: string;
  batchCode: string;
  status: string;
  isDemo?: boolean;
};

function chipToneFromRoast(status: string) {
  const tone = roastStatusTone(status as RoastBatchStatus);
  if (tone === "ok") return "pass" as const;
  if (tone === "warning") return "warn" as const;
  if (tone === "danger") return "hold" as const;
  return "neutral" as const;
}

export function BatchComparePanel({ batches }: { batches: BatchOption[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [rows, setRows] = useState<BatchCompareRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canCompare = selected.length >= 2 && selected.length <= 6;

  function toggle(id: string) {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 6) return prev;
      return [...prev, id];
    });
  }

  const selectedLabels = useMemo(
    () =>
      selected
        .map((id) => batches.find((b) => b.id === id)?.batchCode ?? id)
        .join("、"),
    [selected, batches],
  );

  async function runCompare() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/batch-compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchIds: selected }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(
          explainDomainError(json.error?.code, json.error?.message) ||
            explainHttpFailure(res.status),
        );
        return;
      }
      setRows(json.value);
    } catch {
      setError("网络不可用，无法比较");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {error ? (
        <FormAlert tone="danger" title="比较失败">
          {error}
        </FormAlert>
      ) : null}

      {batches.length < 2 ? (
        <EmptyState
          title="批次不足"
          description="至少需要 2 个烘焙批次才能比较指标。"
        />
      ) : (
        <ul className="grid gap-0 border border-border sm:grid-cols-2">
          {batches.map((b) => {
            const on = selected.includes(b.id);
            return (
              <li key={b.id} className="border-b border-border sm:odd:border-r">
                <button
                  type="button"
                  className={cn(
                    "flex min-h-12 w-full items-center justify-between gap-3 px-3 py-3 text-left text-sm",
                    on ? "bg-primary/10" : "hover:bg-bg-subtle",
                  )}
                  onClick={() => toggle(b.id)}
                  aria-pressed={on}
                >
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="font-medium tabular-nums text-foreground">
                      {b.batchCode}
                    </span>
                    <StatusChip
                      label={
                        ROAST_STATUS_LABEL[b.status as RoastBatchStatus] ??
                        b.status
                      }
                      tone={chipToneFromRoast(b.status)}
                    />
                    {b.isDemo ? <DemoBadge /> : null}
                  </span>
                  <span className="shrink-0 text-xs text-text-tertiary">
                    {on ? "已选" : "选择"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={cn(
            buttonVariants({ size: "lg" }),
            "min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover disabled:opacity-60",
          )}
          disabled={!canCompare || busy}
          onClick={() => void runCompare()}
        >
          {busy ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              比较中…
            </span>
          ) : (
            "比较所选批次"
          )}
        </button>
        <p className="text-xs text-text-tertiary">
          已选 {selected.length}：{selectedLabels || "—"}（2–6 个）
        </p>
      </div>

      {rows ? (
        <>
          <div className="hidden overflow-x-auto border border-border md:block">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead>
                <tr className="border-b border-border text-text-tertiary">
                  <th className="px-3 py-3 font-medium">批次</th>
                  <th className="px-3 py-3 font-medium">状态</th>
                  <th className="px-3 py-3 font-medium">计划投豆</th>
                  <th className="px-3 py-3 font-medium">熟豆 / 质量</th>
                  <th className="px-3 py-3 font-medium">最近杯测</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.roastBatchId} className="border-b border-border">
                    <td className="px-3 py-3 font-medium tabular-nums">
                      {r.batchCode}
                    </td>
                    <td className="px-3 py-3">
                      <StatusChip
                        label={
                          ROAST_STATUS_LABEL[r.status as RoastBatchStatus] ??
                          r.status
                        }
                        tone={chipToneFromRoast(r.status)}
                      />
                    </td>
                    <td className="px-3 py-3 tabular-nums">
                      {r.plannedInputGrams == null
                        ? "—"
                        : `${(r.plannedInputGrams / 1000).toFixed(2)} kg`}
                    </td>
                    <td className="px-3 py-3">
                      <span className="tabular-nums">
                        {r.roastedLotCode ?? "—"}
                      </span>
                      {r.qualityStatus ? (
                        <>
                          {" "}
                          <StatusChip
                            label={
                              QUALITY_STATUS_LABEL[
                                r.qualityStatus as QualityStatus
                              ]
                            }
                          />
                        </>
                      ) : null}
                    </td>
                    <td className="px-3 py-3">
                      <MetricValue>
                        {r.latestCuppingTotal == null
                          ? "—"
                          : r.latestCuppingTotal.toFixed(2)}
                      </MetricValue>
                      {r.latestCuppingDecision
                        ? ` · ${QUALITY_DECISION_LABEL[r.latestCuppingDecision as CuppingQualityDecision] ?? r.latestCuppingDecision}`
                        : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="divide-y divide-border border border-border md:hidden">
            {rows.map((r) => (
              <li key={r.roastBatchId} className="flex flex-col gap-2 px-3 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium tabular-nums">{r.batchCode}</span>
                  <StatusChip
                    label={
                      ROAST_STATUS_LABEL[r.status as RoastBatchStatus] ??
                      r.status
                    }
                    tone={chipToneFromRoast(r.status)}
                  />
                </div>
                <p className="text-sm text-text-secondary">
                  计划投豆{" "}
                  <span className="tabular-nums">
                    {r.plannedInputGrams == null
                      ? "—"
                      : `${(r.plannedInputGrams / 1000).toFixed(2)} kg`}
                  </span>
                </p>
                <p className="text-sm text-text-secondary">
                  熟豆 {r.roastedLotCode ?? "—"}
                  {r.qualityStatus
                    ? ` · ${QUALITY_STATUS_LABEL[r.qualityStatus as QualityStatus]}`
                    : ""}
                </p>
                <p className="text-sm text-text-secondary">
                  杯测合计{" "}
                  <MetricValue>
                    {r.latestCuppingTotal == null
                      ? "—"
                      : r.latestCuppingTotal.toFixed(2)}
                  </MetricValue>
                  {r.latestCuppingDecision
                    ? ` · ${QUALITY_DECISION_LABEL[r.latestCuppingDecision as CuppingQualityDecision]}`
                    : ""}
                </p>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

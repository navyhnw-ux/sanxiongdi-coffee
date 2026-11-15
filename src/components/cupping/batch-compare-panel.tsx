"use client";

import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { StatusBadge } from "@/components/ui/status-badge";
import { MetricValue } from "@/components/ui/metric";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import {
  QUALITY_DECISION_LABEL,
  QUALITY_STATUS_LABEL,
} from "./cupping-labels";
import {
  ROAST_STATUS_LABEL,
  roastStatusTone,
} from "@/lib/roast-labels";
import type { BatchCompareRow } from "@/services/cupping-service";
import type { CuppingQualityDecision } from "@/domain/cupping";
import type { RoastBatchStatus } from "@/domain/roast-batch";
import type { QualityStatus } from "@/domain/types";

function roastStatusLabel(status: string): string {
  return (
    ROAST_STATUS_LABEL[status as RoastBatchStatus] ?? status
  );
}

type BatchOption = { id: string; batchCode: string; status: string };

export function BatchComparePanel({ batches }: { batches: BatchOption[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [rows, setRows] = useState<BatchCompareRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canCompare = selected.length >= 2 && selected.length <= 6;

  function toggle(id: string) {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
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
      setError(explainHttpFailure(500));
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
        <FormAlert tone="info" title="批次不足">
          至少需要 2 个烘焙批次才能比较。请先完成更多烘焙。
        </FormAlert>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {batches.map((b) => {
            const on = selected.includes(b.id);
            return (
              <li key={b.id}>
                <button
                  type="button"
                  className={`flex min-h-11 w-full items-center justify-between rounded-lg border px-3 text-left text-sm ${
                    on
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border bg-card"
                  }`}
                  onClick={() => toggle(b.id)}
                >
                  <span>{b.batchCode}</span>
                  <StatusBadge
                    label={roastStatusLabel(b.status)}
                    tone={roastStatusTone(b.status as RoastBatchStatus)}
                  />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          className="min-h-11"
          disabled={!canCompare || busy}
          onClick={() => void runCompare()}
        >
          {busy ? <Loader2 className="animate-spin" /> : null}
          比较所选批次
        </Button>
        <p className="text-xs text-muted-foreground">
          已选 {selected.length}：{selectedLabels || "—"}（2–6 个）
        </p>
      </div>

      {rows ? (
        <div className="overflow-x-auto border-y border-border">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="py-3 pr-3 font-medium">批次</th>
                <th className="py-3 pr-3 font-medium">状态</th>
                <th className="py-3 pr-3 font-medium">计划投豆</th>
                <th className="py-3 pr-3 font-medium">熟豆 / 质量</th>
                <th className="py-3 pr-3 font-medium">最近杯测</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.roastBatchId} className="border-b border-border/70">
                  <td className="py-3 pr-3 font-medium">{r.batchCode}</td>
                  <td className="py-3 pr-3">
                    <StatusBadge
                      label={roastStatusLabel(r.status)}
                      tone={roastStatusTone(r.status as RoastBatchStatus)}
                    />
                  </td>
                  <td className="py-3 pr-3 tabular-nums">
                    {r.plannedInputGrams == null
                      ? "—"
                      : `${(r.plannedInputGrams / 1000).toFixed(2)} kg`}
                  </td>
                  <td className="py-3 pr-3">
                    {r.roastedLotCode ?? "—"}
                    {r.qualityStatus ? (
                      <>
                        {" "}
                        <StatusBadge
                          label={
                            QUALITY_STATUS_LABEL[r.qualityStatus as QualityStatus]
                          }
                        />
                      </>
                    ) : null}
                  </td>
                  <td className="py-3 pr-3">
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
      ) : null}
    </div>
  );
}

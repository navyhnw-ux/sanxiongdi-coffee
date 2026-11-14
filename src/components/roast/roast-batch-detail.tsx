"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import type { RoastBatchDetail } from "@/services/roast-service";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { MetricValue } from "@/components/ui/metric";
import { StatusBadge } from "@/components/ui/status-badge";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import { formatTimeZh, formatWeightGrams } from "@/lib/format";
import {
  EVENT_LABEL,
  ROAST_STATUS_LABEL,
  roastStatusTone,
} from "@/lib/roast-labels";
import type { RoastBatchEventType } from "@/domain/roast-batch";
import { cn } from "@/lib/utils";

const FLOOR_EVENTS: RoastBatchEventType[] = [
  "charge",
  "yellow",
  "fcs",
  "drop",
];

export function RoastBatchDetailView({
  initial,
}: {
  initial: RoastBatchDetail;
}) {
  const router = useRouter();
  const [detail, setDetail] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actualKg, setActualKg] = useState(
    initial.batch.actualInputGrams != null
      ? String(initial.batch.actualInputGrams / 1000)
      : "",
  );
  const [dropKg, setDropKg] = useState(
    initial.batch.dropOutputGrams != null
      ? String(initial.batch.dropOutputGrams / 1000)
      : "",
  );
  const [returnKg, setReturnKg] = useState("");

  const { batch, inputs, events, roastedLot, netIssuedGrams, completeness } =
    detail;

  async function callApi(
    path: string,
    init?: RequestInit,
    label = "working",
  ): Promise<boolean> {
    setError(null);
    setBusy(label);
    try {
      const res = await fetch(path, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          ...(init?.headers ?? {}),
        },
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(
          res.status >= 500
            ? explainHttpFailure(res.status, json.error?.message)
            : explainDomainError(json.error?.code, json.error?.message),
        );
        return false;
      }
      setDetail(json.value as RoastBatchDetail);
      router.refresh();
      return true;
    } catch {
      setError(explainHttpFailure(500));
      return false;
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 scroll-mb-[calc(4.5rem+1.75rem+env(safe-area-inset-bottom,0px))] md:scroll-mb-0">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-display text-2xl tracking-tight text-brand-ink tabular-nums md:text-3xl">
            {batch.batchCode}
          </h1>
          <StatusBadge
            label={ROAST_STATUS_LABEL[batch.status]}
            tone={roastStatusTone(batch.status)}
          />
        </div>
        <p className="text-sm text-muted-foreground">
          {batch.operatorName ? `${batch.operatorName} · ` : ""}
          {formatTimeZh(batch.createdAt)}
          {batch.targetNotes ? ` · ${batch.targetNotes}` : ""}
        </p>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/production/roasts/${batch.id}/curve`}
            className={cn(
              buttonVariants({ variant: "outline" }),
              "min-h-11 w-fit",
            )}
          >
            曲线导入与分析
          </Link>
          <Link
            href={`/production/suggestions/${batch.id}`}
            className={cn(
              buttonVariants({ variant: "outline" }),
              "min-h-11 w-fit",
            )}
          >
            建议引擎（试验）
          </Link>
        </div>
      </header>

      {error ? (
        <FormAlert tone="danger" title="操作未完成">
          {error}
        </FormAlert>
      ) : null}

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="flex flex-col gap-0.5 border-b border-border pb-2">
          <span className="text-xs text-muted-foreground">净领料</span>
          <MetricValue>{formatWeightGrams(netIssuedGrams)}</MetricValue>
        </div>
        <div className="flex flex-col gap-0.5 border-b border-border pb-2">
          <span className="text-xs text-muted-foreground">计划投豆</span>
          <MetricValue>
            {batch.plannedInputGrams != null
              ? formatWeightGrams(batch.plannedInputGrams)
              : "—"}
          </MetricValue>
        </div>
        <div className="flex flex-col gap-0.5 border-b border-border pb-2">
          <span className="text-xs text-muted-foreground">实际投豆</span>
          <MetricValue>
            {batch.actualInputGrams != null
              ? formatWeightGrams(batch.actualInputGrams)
              : "—"}
          </MetricValue>
        </div>
        <div className="flex flex-col gap-0.5 border-b border-border pb-2">
          <span className="text-xs text-muted-foreground">下豆重量</span>
          <MetricValue>
            {batch.dropOutputGrams != null
              ? formatWeightGrams(batch.dropOutputGrams)
              : "—"}
          </MetricValue>
        </div>
      </section>

      {!completeness.complete && (
        <p className="text-sm text-warning-foreground">
          待补全：{completeness.missing.join("、")}
        </p>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">投入行</h2>
        <ul className="divide-y divide-border rounded-lg border border-border">
          {inputs.map((line) => (
            <li
              key={line.id}
              className="flex flex-col gap-1 px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="tabular-nums text-muted-foreground">
                #{line.lineNo}
              </span>
              <div className="flex flex-wrap gap-3">
                <span>
                  计划{" "}
                  <MetricValue className="inline text-sm">
                    {formatWeightGrams(line.plannedGrams)}
                  </MetricValue>
                </span>
                <span>
                  已领{" "}
                  <MetricValue className="inline text-sm">
                    {formatWeightGrams(line.issuedGrams)}
                  </MetricValue>
                </span>
                <span>
                  已退{" "}
                  <MetricValue className="inline text-sm">
                    {formatWeightGrams(line.returnedGrams)}
                  </MetricValue>
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {batch.status === "draft" && (
        <div className="flex flex-wrap gap-2">
          <Button
            className="min-h-11"
            disabled={!!busy}
            onClick={() =>
              void callApi(
                `/api/roast-batches/${batch.id}/issue`,
                {
                  method: "POST",
                  body: JSON.stringify({
                    idempotencyKey: `detail-issue-${batch.id}`,
                  }),
                },
                "issue",
              )
            }
          >
            {busy === "issue" ? (
              <>
                <Loader2 className="animate-spin" /> 领料中
              </>
            ) : (
              "确认领料"
            )}
          </Button>
        </div>
      )}

      {batch.status === "ready" && (
        <Button
          className="min-h-11"
          disabled={!!busy}
          onClick={() =>
            void callApi(`/api/roast-batches/${batch.id}/start`, {
              method: "POST",
            }, "start")
          }
        >
          {busy === "start" ? (
            <>
              <Loader2 className="animate-spin" /> 开始中
            </>
          ) : (
            "开始烘焙"
          )}
        </Button>
      )}

      {(batch.status === "roasting" || batch.status === "awaiting_review") && (
        <>
          <section className="flex flex-col gap-3 rounded-lg border border-border p-4">
            <h2 className="text-sm font-medium">现场事件</h2>
            <p className="text-xs text-muted-foreground">
              曲线实时区属 Sprint 3；此处仅记录事件时间戳。
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {FLOOR_EVENTS.map((ev) => (
                <Button
                  key={ev}
                  variant="outline"
                  className="min-h-11"
                  disabled={!!busy}
                  onClick={() =>
                    void callApi(
                      `/api/roast-batches/${batch.id}/events`,
                      {
                        method: "POST",
                        body: JSON.stringify({ eventType: ev }),
                      },
                      `ev-${ev}`,
                    )
                  }
                >
                  {busy === `ev-${ev}` ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    EVENT_LABEL[ev]
                  )}
                </Button>
              ))}
            </div>
            {events.length > 0 && (
              <ul className="mt-2 space-y-1 text-sm">
                {events.map((ev) => (
                  <li key={ev.id} className="flex justify-between gap-2">
                    <span>{EVENT_LABEL[ev.eventType] ?? ev.eventType}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {formatTimeZh(ev.occurredAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="flex flex-col gap-3 rounded-lg border border-border p-4">
            <h2 className="text-sm font-medium">实际投入 / 产出</h2>
            <p className="text-xs text-muted-foreground">
              实际投豆 ≠ 领料量；下豆口径默认「下豆即刻」。
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="实际投豆（kg）">
                <Input
                  inputMode="decimal"
                  value={actualKg}
                  onChange={(e) => setActualKg(e.target.value)}
                  className="min-h-11 tabular-nums"
                />
              </Field>
              <Field label="下豆重量（kg）">
                <Input
                  inputMode="decimal"
                  value={dropKg}
                  onChange={(e) => setDropKg(e.target.value)}
                  className="min-h-11 tabular-nums"
                />
              </Field>
            </div>
            <Button
              className="min-h-11 w-fit"
              disabled={!!busy}
              onClick={() => {
                const a = Math.round(Number(actualKg) * 1000);
                const d = Math.round(Number(dropKg) * 1000);
                if (!Number.isFinite(a) || !Number.isFinite(d)) {
                  setError("请输入有效重量（kg）。");
                  return;
                }
                void callApi(
                  `/api/roast-batches/${batch.id}/weights`,
                  {
                    method: "POST",
                    body: JSON.stringify({
                      actualInputGrams: a,
                      dropOutputGrams: d,
                      outputMeasurePoint: "drop_hot",
                    }),
                  },
                  "weights",
                );
              }}
            >
              {busy === "weights" ? (
                <>
                  <Loader2 className="animate-spin" /> 保存中
                </>
              ) : (
                "保存重量"
              )}
            </Button>
          </section>

          {inputs[0] && inputs[0].issuedGrams > inputs[0].returnedGrams && (
            <section className="flex flex-col gap-3 rounded-lg border border-border p-4">
              <h2 className="text-sm font-medium">退料</h2>
              <Field label="退料量（kg）" hint="须关联原领料单；不可超过可退余额。">
                <Input
                  inputMode="decimal"
                  value={returnKg}
                  onChange={(e) => setReturnKg(e.target.value)}
                  className="min-h-11 tabular-nums"
                />
              </Field>
              <Button
                variant="outline"
                className="min-h-11 w-fit"
                disabled={!!busy}
                onClick={() => {
                  const g = Math.round(Number(returnKg) * 1000);
                  if (!Number.isFinite(g) || g <= 0) {
                    setError("请输入有效退料量。");
                    return;
                  }
                  void callApi(
                    `/api/roast-batches/${batch.id}/return`,
                    {
                      method: "POST",
                      body: JSON.stringify({
                        inputLineId: inputs[0].id,
                        quantityGrams: g,
                        idempotencyKey: `return-${batch.id}-${Date.now()}`,
                      }),
                    },
                    "return",
                  );
                }}
              >
                {busy === "return" ? (
                  <>
                    <Loader2 className="animate-spin" /> 退料中
                  </>
                ) : (
                  "确认退料"
                )}
              </Button>
            </section>
          )}

          <Button
            className="min-h-11"
            disabled={!!busy}
            onClick={() =>
              void callApi(`/api/roast-batches/${batch.id}/finish`, {
                method: "POST",
              }, "finish")
            }
          >
            {busy === "finish" ? (
              <>
                <Loader2 className="animate-spin" /> 结束中
              </>
            ) : (
              "结束烘焙"
            )}
          </Button>
        </>
      )}

      {roastedLot && (
        <section className="rounded-lg border border-border p-4 text-sm">
          <h2 className="font-medium">熟豆批次</h2>
          <p className="mt-1 tabular-nums">
            {roastedLot.lotCode} ·{" "}
            <MetricValue className="inline text-sm">
              {formatWeightGrams(roastedLot.onHandGrams)}
            </MetricValue>{" "}
            · 待质检
          </p>
        </section>
      )}
    </div>
  );
}

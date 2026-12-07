"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import type { RoastBatchDetail } from "@/services/roast-service";
import { RoastCurveReplay } from "@/components/roast/roast-curve-replay";
import type { CurveReplay } from "@/lib/load-efficiency";
import { canTransition } from "@/domain/roast-batch";
import { multiLineIssueRefusal } from "@/domain/efficiency";
import { useStudioAccess } from "@/lib/use-studio-access";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { MetricValue } from "@/components/ui/metric";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import { formatTimeZh, formatWeightGrams } from "@/lib/format";
import { useStableIdempotencyKey } from "@/lib/idempotency-key";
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
  lotLabels,
  peers,
  curve,
  cancelAvailable,
  tabletMode = false,
}: {
  initial: RoastBatchDetail;
  lotLabels: Record<string, string>;
  peers: Array<{ id: string; batchCode: string }>;
  curve: CurveReplay | null;
  /** 服务端判断有无可信登录。缺省视为不可用。 */
  cancelAvailable?: boolean;
  tabletMode?: boolean;
}) {
  const router = useRouter();
  const access = useStudioAccess();
  const lock = useRef(false);
  const [detail, setDetail] = useState(initial);
  const [eventUncertain, setEventUncertain] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const returnKey = useStableIdempotencyKey(`return-${initial.batch.id}`);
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
  const [lossReason, setLossReason] = useState(initial.batch.lossReason ?? "");
  const [returnKg, setReturnKg] = useState("");
  const [cancelArmed, setCancelArmed] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  const { batch, inputs, events, roastedLot, netIssuedGrams, completeness } =
    detail;

  const issuedTotalGrams = inputs.reduce((s, i) => s + i.issuedGrams, 0);
  const returnedTotalGrams = inputs.reduce((s, i) => s + i.returnedGrams, 0);
  const actualGrams = batch.actualInputGrams ?? 0;
  /** 可退上限：须留给实际投豆，保证 实际投豆 + 退料 ≤ 已领 */
  const maxReturnGrams = Math.max(
    0,
    issuedTotalGrams - returnedTotalGrams - actualGrams,
  );
  const actualExceedsNet =
    batch.actualInputGrams != null &&
    batch.actualInputGrams > 0 &&
    batch.actualInputGrams > netIssuedGrams;

  async function readAuthoritative(): Promise<RoastBatchDetail | null> {
    try {
      const res = await fetch(`/api/roast-batches/${initial.batch.id}`);
      const json = await res.json();
      if (!res.ok || !json.ok) return null;
      const next = json.value as RoastBatchDetail;
      setDetail(next);
      return next;
    } catch {
      return null;
    }
  }

  async function callApi(
    path: string,
    init?: RequestInit,
    label = "working",
  ): Promise<boolean> {
    if (lock.current || !access.canWrite) return false;
    lock.current = true;
    setError(null);
    setBusy(label);
    const eventCall = label.startsWith("ev-");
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
        const fresh = await readAuthoritative();
        if (!fresh) {
          if (eventCall) setEventUncertain(true);
          setError("请求失败，且无法重新读取批次。请刷新页面。事件写入不幂等，不要连点同一事件。");
        } else {
          setError(
            res.status >= 500
              ? explainHttpFailure(res.status, json.error?.message)
              : explainDomainError(json.error?.code, json.error?.message),
          );
        }
        return false;
      }
      setDetail(json.value as RoastBatchDetail);
      setEventUncertain(false);
      router.refresh();
      return true;
    } catch {
      const fresh = await readAuthoritative();
      if (!fresh) {
        if (eventCall) setEventUncertain(true);
        setError("网络中断，无法确认是否已写入。请刷新页面后再看已有记录，不要连点。");
      } else if (eventCall) {
        setError("网络中断后已重新读取批次。若按钮显示已记，说明写入成功，不要再点。");
      } else {
        setError("网络中断。已重新读取批次，请按当前状态继续。");
      }
      return false;
    } finally {
      lock.current = false;
      setBusy(null);
    }
  }

  const description = [
    batch.operatorName,
    formatTimeZh(batch.createdAt),
    batch.targetNotes,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5 scroll-mb-[calc(4.5rem+1.75rem+env(safe-area-inset-bottom,0px))] md:scroll-mb-0">
      <Toolbar sectionLabel={tabletMode ? undefined : "烘焙生产"} title={batch.batchCode} description={description || undefined}>
        <StatusBadge
          label={ROAST_STATUS_LABEL[batch.status]}
          tone={roastStatusTone(batch.status)}
        />
        <Link
          href={tabletMode ? "/tablet/roast" : "/production/roasts"}
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "min-h-11",
          )}
        >
          批次列表
        </Link>
        {!tabletMode ? (
          <Link
          href="/production/live"
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "min-h-11",
          )}
        >
          现场模式
        </Link>
        ) : null}
        {!tabletMode ? (
          <Link
          href={`/production/roasts/${batch.id}/curve`}
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "min-h-11",
          )}
        >
          曲线导入与分析
        </Link>
        ) : null}
        {!tabletMode ? (
          <Link
          href={`/production/suggestions/${batch.id}`}
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "min-h-11",
          )}
        >
          建议引擎
        </Link>
        ) : null}
      </Toolbar>

      {error ? (
        <FormAlert tone="danger" title="操作未完成">
          {error}
        </FormAlert>
      ) : null}
      {batch.status === "draft" && multiLineIssueRefusal(inputs.length) ? (
        <FormAlert tone="warning" title="不能确认领料" >
          {multiLineIssueRefusal(inputs.length)}
        </FormAlert>
      ) : null}
      {access.ready && !access.canWrite ? (
        <FormAlert tone="info" title="只读">
          当前角色不能领料、记事件、改重量或结束批次。本地接口仍不校验角色，云端权限这次没有验证。
        </FormAlert>
      ) : null}

      <section className={cn("grid grid-cols-2 gap-3 sm:grid-cols-4", !tabletMode && "os-workspace-metrics border border-border p-3")}>
        <div className="flex flex-col gap-0.5 border-b border-border pb-2">
          <span className="text-xs text-text-tertiary">净领料</span>
          <MetricValue>{formatWeightGrams(netIssuedGrams)}</MetricValue>
        </div>
        <div className="flex flex-col gap-0.5 border-b border-border pb-2">
          <span className="text-xs text-text-tertiary">计划投豆</span>
          <MetricValue>
            {batch.plannedInputGrams != null
              ? formatWeightGrams(batch.plannedInputGrams)
              : "—"}
          </MetricValue>
        </div>
        <div className="flex flex-col gap-0.5 border-b border-border pb-2">
          <span className="text-xs text-text-tertiary">实际投豆</span>
          <MetricValue>
            {batch.actualInputGrams != null
              ? formatWeightGrams(batch.actualInputGrams)
              : "—"}
          </MetricValue>
        </div>
        <div className="flex flex-col gap-0.5 border-b border-border pb-2">
          <span className="text-xs text-text-tertiary">下豆重量</span>
          <MetricValue>
            {batch.dropOutputGrams != null
              ? formatWeightGrams(batch.dropOutputGrams)
              : "—"}
          </MetricValue>
        </div>
      </section>

      {!completeness.complete && (
        <p className="text-sm text-status-warn">
          待补全：{completeness.missing.join("、")}
        </p>
      )}

      <RoastCurveReplay
        batchId={batch.id}
        actualInputGrams={batch.actualInputGrams}
        dropOutputGrams={batch.dropOutputGrams}
        outputMeasurePoint={batch.outputMeasurePoint}
        curve={curve}
        peers={peers}
      />

      {actualExceedsNet ? (
        <FormAlert tone="danger" title="重量不一致">
          实际投豆已超过净领料。请先下调实际投豆，或确认历史退料是否有误；在修正前不可再退料。
        </FormAlert>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-text-secondary">投入行</h2>
        <ul className="divide-y divide-border border border-border">
          {inputs.map((line) => (
            <li
              key={line.id}
              className="flex flex-col gap-1 px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="text-sm text-foreground">
                <span className="tabular-nums text-text-tertiary">#{line.lineNo}</span>{" "}
                {lotLabels[line.greenBeanLotId] ?? "未命名生豆"}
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

      {batch.status === "draft" && !multiLineIssueRefusal(inputs.length) ? (
        <div className="flex flex-wrap gap-2">
          <Button
            className="min-h-11"
            disabled={!!busy || !access.canWrite}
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
      ) : null}

      {batch.status === "ready" && (
        <Button
          className="min-h-11"
          disabled={!!busy || !access.canWrite}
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
            <p className="text-xs text-text-tertiary">
              转黄、一爆、下豆只写入台账时间。已有同类事件后按钮锁定：服务层不保证事件幂等，锁定不能代替底层去重。
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {FLOOR_EVENTS.map((ev) => {
                const already = events.some((item) => item.eventType === ev);
                return (
                <Button
                  key={ev}
                  variant={ev === "charge" ? "outline" : "default"}
                  className="min-h-11"
                  disabled={!!busy || already || eventUncertain || !access.canWrite}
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
                  ) : already ? (
                    `${EVENT_LABEL[ev]}已记`
                  ) : (
                    EVENT_LABEL[ev]
                  )}
                </Button>
                );
              })}
            </div>
            {events.length > 0 && (
              <ul className="mt-2 space-y-1 text-sm">
                {events.map((ev) => (
                  <li key={ev.id} className="flex justify-between gap-2">
                    <span>{EVENT_LABEL[ev.eventType] ?? ev.eventType}</span>
                    <span className="tabular-nums text-text-tertiary">
                      {formatTimeZh(ev.occurredAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="flex flex-col gap-3 rounded-lg border border-border p-4">
            <h2 className="text-sm font-medium">实际投入 / 产出</h2>
            <p className="text-xs text-text-tertiary">
              结束后若记录完整会生成熟豆批次；若缺重量则进入待补全，此时仍可在这里保存。完成后服务不再接受改重。实际投豆不能超过净领料。
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="实际投豆（kg）" htmlFor="actual-kg">
                <Input
                  id="actual-kg"
                  inputMode="decimal"
                  value={actualKg}
                  onChange={(e) => setActualKg(e.target.value)}
                  className="min-h-11 tabular-nums"
                />
              </Field>
              <Field label="下豆重量（kg）" htmlFor="drop-kg">
                <Input
                  id="drop-kg"
                  inputMode="decimal"
                  value={dropKg}
                  onChange={(e) => setDropKg(e.target.value)}
                  className="min-h-11 tabular-nums"
                />
              </Field>
            </div>
            <Field
              label="损耗原因"
              htmlFor="loss-reason"
              hint="下豆比投豆轻时必填，例如正常失水；异常损耗请写明。"
            >
              <div className="flex flex-wrap gap-2">
                <Input
                  id="loss-reason"
                  value={lossReason}
                  onChange={(e) => setLossReason(e.target.value)}
                  className="min-h-11 min-w-0 flex-1"
                  placeholder="例如：水分散失"
                />
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={!!busy}
                  onClick={() => setLossReason("水分散失")}
                >
                  正常失水
                </Button>
              </div>
            </Field>
            <Button
              className="min-h-11 w-fit"
              disabled={!!busy || !access.canWrite}
              onClick={() => {
                const a = Math.round(Number(actualKg) * 1000);
                const d = Math.round(Number(dropKg) * 1000);
                if (!Number.isFinite(a) || !Number.isFinite(d)) {
                  setError("请输入有效重量（kg）。");
                  return;
                }
                if (a > d && !lossReason.trim()) {
                  setError("下豆比投豆轻，请填写损耗原因。");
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
                      lossReason: a > d ? lossReason.trim() : null,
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

          {inputs[0] && maxReturnGrams > 0 && !actualExceedsNet ? (
            <section className="flex flex-col gap-3 rounded-lg border border-border p-4">
              <h2 className="text-sm font-medium">退料</h2>
              <Field
                label="退料量（kg）"
                hint={`须关联原领料单；最多可退 ${formatWeightGrams(maxReturnGrams)}（已留出实际投豆）。实际投豆 + 退料不可超过已领料。`}
              >
                <Input
                  inputMode="decimal"
                  value={returnKg}
                  onChange={(e) => setReturnKg(e.target.value)}
                  className="min-h-11 tabular-nums"
                  disabled={!!busy}
                />
              </Field>
              <Button
                variant="outline"
                className="min-h-11 w-fit"
                disabled={!!busy || !access.canWrite}
                onClick={() => {
                  const g = Math.round(Number(returnKg) * 1000);
                  if (!Number.isFinite(g) || g <= 0) {
                    setError("请输入有效退料量。");
                    return;
                  }
                  if (g > maxReturnGrams) {
                    setError(
                      `退料过多：最多可退 ${formatWeightGrams(maxReturnGrams)}（实际投豆 + 退料不能超过已领料）。`,
                    );
                    return;
                  }
                  void callApi(
                    `/api/roast-batches/${batch.id}/return`,
                    {
                      method: "POST",
                      body: JSON.stringify({
                        inputLineId: inputs[0]!.id,
                        quantityGrams: g,
                        idempotencyKey: returnKey,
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
          ) : null}

          <Button
            className="min-h-11"
            disabled={!!busy || !access.canWrite}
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
          <p className="mt-1 text-xs text-text-secondary">
            结束烘焙且记录完整时，由现有流程生成。这里不另写库存。
          </p>
        </section>
      )}

      {canTransition(batch.status, "cancelled") ? (
        <section className="flex flex-col gap-3 border border-border p-4">
          <h2 className="text-sm font-medium">取消批次</h2>
          {!cancelAvailable ? (
            <p className="text-sm text-text-secondary">
              此开发版没有可信登录身份，取消入口已关闭。直接调用也会被拒绝，不会改批次，也不会退料。
            </p>
          ) : (
            <p className="text-sm text-text-secondary">
              取消不会自动退料，也不会把已消耗的生豆加回库存。净领料必须已经是 0，否则现有取消会被拒绝。
              当前净领料 {formatWeightGrams(netIssuedGrams)}。只读角色会被服务端拒绝。
            </p>
          )}
          {cancelAvailable && netIssuedGrams > 0 ? (
            <p className="text-sm text-status-warn">请先退回全部未消耗领料，再取消。</p>
          ) : null}
          {cancelAvailable && netIssuedGrams === 0 && cancelArmed ? (
            <>
              <Field label="取消原因">
                <Input
                  value={cancelReason}
                  onChange={(event) => setCancelReason(event.target.value)}
                  className="min-h-11"
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="destructive"
                  className="min-h-11"
                  disabled={!!busy || !access.canWrite}
                  onClick={() =>
                    void callApi(
                      `/api/roast-batches/${batch.id}/cancel`,
                      {
                        method: "POST",
                        body: JSON.stringify({ reason: cancelReason || null }),
                      },
                      "cancel",
                    )
                  }
                >
                  {busy === "cancel" ? (
                    <>
                      <Loader2 className="animate-spin" /> 取消中
                    </>
                  ) : (
                    "确认取消"
                  )}
                </Button>
                <Button
                  variant="outline"
                  className="min-h-11"
                  disabled={!!busy}
                  onClick={() => setCancelArmed(false)}
                >
                  返回
                </Button>
              </div>
            </>
          ) : null}
          {cancelAvailable && netIssuedGrams === 0 && !cancelArmed ? (
            <Button
              variant="outline"
              className="min-h-11 w-fit"
              disabled={!!busy || !access.canWrite}
              onClick={() => setCancelArmed(true)}
            >
              取消这批
            </Button>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

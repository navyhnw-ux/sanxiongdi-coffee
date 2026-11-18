"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/form-alert";
import { StatusChip } from "@/components/ui/status-chip";
import { Toolbar } from "@/components/ui/toolbar";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import { formatTimeZh } from "@/lib/format";
import { ROAST_STATUS_LABEL, roastStatusTone } from "@/lib/roast-labels";
import { cn } from "@/lib/utils";
import type { RoastBatchStatus } from "@/domain/roast-batch";

type FloorBatch = {
  id: string;
  batchCode: string;
  status: RoastBatchStatus;
  operatorName: string | null;
  createdAt: string;
  isDemo?: boolean;
};

const EVENTS: Array<{ type: string; label: string }> = [
  { type: "charge", label: "入豆" },
  { type: "yellow", label: "转黄" },
  { type: "fcs", label: "一爆" },
  { type: "fce", label: "一爆结束" },
  { type: "drop", label: "出豆" },
];

export function FloorMode({ initialBatches }: { initialBatches: FloorBatch[] }) {
  const [batches, setBatches] = useState(initialBatches);
  const [activeId, setActiveId] = useState(
    initialBatches.find((b) => b.status === "roasting")?.id ??
      initialBatches[0]?.id ??
      null,
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const eventLock = useRef(false);
  const [eventUncertain, setEventUncertain] = useState(false);

  const active = batches.find((b) => b.id === activeId) ?? null;

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/roast-batches");
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(
          explainDomainError(json.error?.code, json.error?.message) ||
            explainHttpFailure(res.status),
        );
        return;
      }
      const list = (json.value as FloorBatch[]).filter((b) =>
        ["roasting", "ready", "awaiting_review", "draft"].includes(b.status),
      );
      setBatches(list);
      if (activeId && !list.some((b) => b.id === activeId)) {
        setActiveId(list[0]?.id ?? null);
      }
    } catch {
      setError("网络不可用，请检查连接后重试");
    } finally {
      setLoading(false);
    }
  }, [activeId]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void refresh();
    }, 0);
    return () => window.clearTimeout(t);
  }, [refresh]);

  async function postEvent(type: string) {
    if (!active || eventLock.current || eventUncertain) return;
    eventLock.current = true;
    setBusy(type);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/roast-batches/${active.id}/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventType: type }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        const fresh = await fetch(`/api/roast-batches/${active.id}`).then((item) => item.json()).catch(() => null);
        if (!fresh?.ok) {
          setEventUncertain(true);
          setError("事件请求失败，且无法重新读取。事件服务不幂等，请刷新后再看，不要连点。");
        } else {
          setError(
            explainDomainError(json.error?.code, json.error?.message) ||
              explainHttpFailure(res.status),
          );
        }
        return;
      }
      setMessage(`已记录「${EVENTS.find((e) => e.type === type)?.label ?? type}」。再点不会被服务层去重。`);
      await refresh();
    } catch {
      try {
        const res = await fetch(`/api/roast-batches/${active.id}`);
        const json = await res.json();
        if (!res.ok || !json.ok) throw new Error("unread");
        const recorded = Array.isArray(json.value?.events)
          && json.value.events.some((event: { eventType?: string }) => event.eventType === type);
        setError(
          recorded
            ? "网络中断，但批次里已经有这次事件。不要再点。"
            : "网络中断后已重新读取，这次事件不在批次里。确认后再记一次。",
        );
      } catch {
        setEventUncertain(true);
        setError("网络中断，无法确认事件是否已写入。请刷新页面，不要连点。");
      }
    } finally {
      eventLock.current = false;
      setBusy(null);
    }
  }

  /** 仅更新平台内批次状态，不向烘豆机发送任何控制指令 */
  async function startRoastingOnFloor() {
    if (!active) return;
    if (active.status === "roasting" || active.status === "awaiting_review") {
      setMessage("当前批次已可记录事件。");
      return;
    }
    setBusy("start");
    setError(null);
    setMessage(null);
    try {
      if (active.status === "draft") {
        const issueRes = await fetch(`/api/roast-batches/${active.id}/issue`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            idempotencyKey: `floor-issue-${active.id}`,
          }),
        });
        const issueJson = await issueRes.json();
        if (!issueRes.ok || !issueJson.ok) {
          setError(
            explainDomainError(issueJson.error?.code, issueJson.error?.message) ||
              explainHttpFailure(issueRes.status) ||
              "领料失败，无法开始烘焙",
          );
          return;
        }
      }
      if (active.status === "draft" || active.status === "ready") {
        const startRes = await fetch(`/api/roast-batches/${active.id}/start`, {
          method: "POST",
        });
        const startJson = await startRes.json();
        if (!startRes.ok || !startJson.ok) {
          setError(
            explainDomainError(startJson.error?.code, startJson.error?.message) ||
              explainHttpFailure(startRes.status) ||
              "开始烘焙失败",
          );
          return;
        }
      }
      setMessage("已开始烘焙（仅台账状态）。可记录现场事件；未向烘豆机发送控制指令。");
      await refresh();
    } catch {
      setError("网络不可用，开始烘焙未生效");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="floor-dark -mx-4 min-h-[calc(100dvh-8rem)] bg-background px-4 py-5 text-foreground md:-mx-6 md:px-6 landscape:px-4 landscape:py-3">
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5 landscape:max-w-none">
      <Toolbar
        title="车间现场"
        description="只记录现场事件与查看曲线；不下发烘豆机控制指令。"
      >
        <Link
          href="/production/roasts/new"
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11")}
        >
          新建烘焙
        </Link>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11")}
        >
          {loading ? "刷新中…" : "刷新"}
        </button>
      </Toolbar>

      {error ? (
        <FormAlert tone="danger" title="现场操作失败">
          {error}
        </FormAlert>
      ) : null}
      {message ? (
        <p className="rounded-md bg-status-pass-bg px-3 py-2 text-sm text-status-pass" role="status">
          {message}
        </p>
      ) : null}

      {batches.length === 0 ? (
        <EmptyState
          title="暂无进行中的批次"
          description="先新建烘焙并确认领料，进入烘焙中后再回到本页记录事件。"
          action={
            <Link
              href="/production/roasts/new"
              className={cn(buttonVariants({ size: "lg" }), "min-h-11")}
            >
              去新建
            </Link>
          }
        />
      ) : (
        <div className="flex flex-col gap-4 landscape:flex-row landscape:items-stretch">
          <section
            className="min-w-0 flex-1 border border-border bg-bg-elevated"
            aria-label="批次选择"
          >
            <ul className="divide-y divide-border">
              {batches.map((b) => {
                const on = b.id === activeId;
                return (
                  <li key={b.id}>
                    <button
                      type="button"
                      onClick={() => setActiveId(b.id)}
                      className={cn(
                        "flex min-h-14 w-full flex-col gap-1 px-4 py-3 text-left transition-colors",
                        on ? "bg-primary/10" : "hover:bg-bg-subtle",
                      )}
                    >
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold tabular-nums text-foreground">
                          {b.batchCode}
                        </span>
                        <StatusChip
                          label={ROAST_STATUS_LABEL[b.status]}
                          tone={
                            roastStatusTone(b.status) === "ok"
                              ? "pass"
                              : roastStatusTone(b.status) === "warning"
                                ? "warn"
                                : roastStatusTone(b.status) === "danger"
                                  ? "hold"
                                  : "neutral"
                          }
                        />
                        {b.isDemo ? <DemoBadge /> : null}
                      </span>
                      <span className="text-xs text-text-tertiary">
                        {formatTimeZh(b.createdAt)}
                        {b.operatorName ? ` · ${b.operatorName}` : ""}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section
            className="flex min-w-0 flex-[1.4] flex-col gap-3 border border-border bg-bg-elevated p-4"
            aria-label="快捷事件"
          >
            {active ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-text-secondary">
                    当前：
                    <span className="ml-1 font-semibold tabular-nums text-foreground">
                      {active.batchCode}
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {active.status === "draft" || active.status === "ready" ? (
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        onClick={() => void startRoastingOnFloor()}
                        className={cn(
                          buttonVariants({ size: "lg" }),
                          "min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover landscape:min-h-14",
                        )}
                      >
                        {busy === "start" ? (
                          <span className="inline-flex items-center gap-2">
                            <Loader2 className="size-4 animate-spin" aria-hidden />
                            处理中…
                          </span>
                        ) : (
                          "开始烘焙"
                        )}
                      </button>
                    ) : null}
                    <Link
                      href={`/production/roasts/${active.id}/curve`}
                      className={cn(
                        buttonVariants({ variant: "outline", size: "lg" }),
                        "min-h-11 landscape:min-h-14",
                      )}
                    >
                      打开曲线
                    </Link>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 landscape:grid-cols-5">
                  {EVENTS.map((ev) => (
                    <button
                      key={ev.type}
                      type="button"
                      disabled={
                        Boolean(busy) ||
                        eventUncertain ||
                        active.status === "draft" ||
                        active.status === "ready"
                      }
                      onClick={() => void postEvent(ev.type)}
                      className={cn(
                        "inline-flex min-h-11 items-center justify-center rounded-md border border-border-strong bg-primary px-3 text-base font-semibold text-text-on-primary transition hover:bg-primary-hover disabled:opacity-50 landscape:min-h-14",
                      )}
                    >
                      {busy === ev.type ? (
                        <Loader2 className="size-5 animate-spin" aria-hidden />
                      ) : (
                        ev.label
                      )}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-text-tertiary">
                  {active.status === "draft" || active.status === "ready"
                    ? "先点「开始烘焙」将台账置为可记事件状态；不会向烘豆机发送控制指令。"
                    : "机边只读：本页仅写入台账事件，不会向烘豆机发送控制指令。"}
                </p>
              </>
            ) : (
              <p className="text-sm text-text-secondary">请选择左侧批次。</p>
            )}
          </section>
        </div>
      )}
      </div>
    </div>
  );
}

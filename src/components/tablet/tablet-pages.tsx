"use client";

import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { counterStudioHeaders } from "@/lib/tablet-counter";
import { useEffect, useState } from "react";
import { CurveChart } from "@/components/curve/curve-chart";
import type { RoastEvent, RoRPoint, RoastSample } from "@/domain/types";
import { MetricBlock } from "@/components/ui/metric-block";
import { Toolbar } from "@/components/ui/toolbar";
import {
  curveSurface,
  detailHeadline,
  eventSurface,
  isRevokedRead,
  latestSampleReading,
  listSurface,
  partitionBatches,
  showInitialError,
  TABLET_POLL_MS,
} from "@/lib/tablet-follow";
import { TabletInstallGuide } from "./tablet-pwa";
import {
  formatTabletTime,
  TabletAlert,
  TabletEmpty,
  TabletSkeleton,
} from "./tablet-states";
import { TabletGate, useTabletSession } from "./tablet-session";

const STATUS_LABEL: Record<string, string> = {
  draft: "草稿",
  ready: "待烘",
  roasting: "烘焙中",
  awaiting_review: "待复盘",
  completed: "已完成",
  cancelled: "已取消",
};

const EVENT_LABEL: Record<string, string> = {
  charge: "入豆",
  tp: "回温",
  yellow: "转黄",
  fcs: "一爆",
  fce: "一爆结束",
  drop: "出豆",
};

function BatchList({
  title,
  rows,
}: {
  title: string;
  rows: Array<{ id: string; batchCode: string; status: string; updatedAt: string }>;
}) {
  return (
    <section className="tablet-section">
      <div className="tablet-section-heading">
        <h2>{title}</h2>
        <span>{rows.length} 条</span>
      </div>
      {rows.length === 0 ? (
        <TabletEmpty title="没有批次" description="这一组目前是空的。" />
      ) : (
        <ul className="tablet-list">
          {rows.map((row) => (
            <li key={row.id} className="tablet-list-item">
              <Link
                href={`/tablet/batches/${row.id}`}
                className="tablet-list-link"
              >
                <span className="tablet-list-code">{row.batchCode}</span>
                <span className="tablet-list-meta">
                  <span className="tablet-list-status">{STATUS_LABEL[row.status] ?? row.status}</span>
                  <span>{formatTabletTime(row.updatedAt)}</span>
                  <span className="tablet-list-arrow" aria-hidden="true">→</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function TabletHome() {
  const session = useTabletSession();
  if (session.scene === "admin") return <TabletAdminHome />;
  if (session.scene === "floor") return <TabletFloorHome />;
  return <TabletRoastHome />;
}

function TabletAdminHome() {
  const session = useTabletSession();
  const groups = partitionBatches(session.batches);
  const hold = session.batches.filter((batch) => batch.status === "awaiting_review" || batch.status === "cancelled");
  return (
    <TabletGate>
      <Toolbar title="概况" description="库存、异常、生产进度和销售入口。收款未确认前不是已售出。" />
      <div className="grid grid-cols-3 gap-2">
        <p className="border border-border px-3 py-2 font-num tabular-nums">进行中 {groups.inProgress.length} 炉</p>
        <p className="border border-border px-3 py-2 font-num tabular-nums">待复盘或取消 {hold.length}</p>
        <p className="border border-border px-3 py-2">销售以现场订单为准</p>
      </div>
      <div className="tablet-floor-links">
        <Link href="/tablet/inventory" className="tablet-floor-link"><strong>库存</strong><span>生豆与熟豆</span></Link>
        <Link href="/tablet/quality" className="tablet-floor-link"><strong>异常与杯测</strong><span>待复测、隔离、放行</span></Link>
        <Link href="/tablet/roast" className="tablet-floor-link"><strong>生产进度</strong><span>进行中的批次</span></Link>
        <Link href="/tablet/machines" className="tablet-floor-link"><strong>烘焙设备</strong><span>设备在线状态与采样</span></Link>
        <Link href="/tablet/orders" className="tablet-floor-link"><strong>销售概况</strong><span>待商家确认，不是支付成功</span></Link>
      </div>
    </TabletGate>
  );
}

function TabletFloorHome() {
  const session = useTabletSession();
  const groups = partitionBatches(session.batches);
  return (
    <TabletGate>
      <Toolbar title="门店" description="称重销售、现场订单和预烘焙履约在同一工作台完成。" />
      <div className="tablet-floor-links">
        <Link href="/tablet/counter" className="tablet-floor-link">
          <strong>称重销售</strong>
          <span>选规格、核对单袋重量、按官方价结算</span>
        </Link>
        <Link href="/tablet/orders" className="tablet-floor-link">
          <strong>现场订单</strong>
          <span>核对未完成结算，避免重复扣库存</span>
        </Link>
        <Link href="/tablet/preorders" className="tablet-floor-link">
          <strong>预烘焙</strong>
          <span>接单、推进进度、发货</span>
        </Link>
        <Link href="/tablet/inventory" className="tablet-floor-link">
          <strong>库存</strong>
          <span>生豆 {session.phase === "ready" ? "可读" : "待登录"} · 熟豆同步查询</span>
        </Link>
        <Link href="/tablet/scan" className="tablet-floor-link">
          <strong>扫码</strong>
          <span>追溯码只含短码，没有记录时显示暂无记录</span>
        </Link>
      </div>
      <p className="font-num text-sm tabular-nums text-text-secondary">
        生产进行中 {groups.inProgress.length} 炉。烘焙任务在烘焙师场景。
      </p>
    </TabletGate>
  );
}

function TabletRoastHome() {
  const session = useTabletSession();
  const groups = partitionBatches(session.batches);
  return (
    <>
    <TabletGate>
      <Toolbar
        title="生产"
        description="进行中的炉次和库存。曲线只在批次详情里给工作室看。"
      />
      <MetricBlock label="进行中" value={String(groups.inProgress.length)} unit="炉" />
      {groups.inProgress[0] ? (
        <Link href={`/tablet/roast/${groups.inProgress[0].id}`} className="tablet-button is-primary">
          继续 {groups.inProgress[0].batchCode}
        </Link>
      ) : (
        <Link href="/tablet/roast/new" className="tablet-button is-primary">
          新建烘焙计划
        </Link>
      )}
      <BatchList title="进行中" rows={groups.inProgress} />
      {session.memberships.length > 1 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-medium">切换工作室</h2>
          <ul className="flex flex-col gap-2">
            {session.memberships.map((item) => (
              <li key={item.studioId}>
                <button
                  type="button"
                  className="min-h-11 w-full border border-border bg-bg-elevated px-4 text-left"
                  onClick={() => void session.switchStudio(item.studioId)}
                >
                  {item.name}
                  {item.studioId === session.studioId ? " · 当前" : ""}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </TabletGate>
    <TabletInstallGuide />
    </>
  );
}

export function TabletBatches() {
  const session = useTabletSession();
  const groups = partitionBatches(session.batches);
  return (
    <TabletGate>
      <Toolbar title="批次" description="进行中的炉次，以及最近和历史记录。" />
      <BatchList title="进行中" rows={groups.inProgress} />
      <BatchList title="最近与历史" rows={groups.history} />
    </TabletGate>
  );
}

type DetailEvent = { id: string; eventType: string; occurredAt: string };
type CurveValue = {
  updatedAt?: string;
  samples?: RoastSample[];
  rorPoints?: RoRPoint[];
  importedEvents?: RoastEvent[];
} | null;

export function TabletBatchDetail({ batchId }: { batchId: string }) {
  const session = useTabletSession();
  const [detailError, setDetailError] = useState<string | null>(null);
  const [curveError, setCurveError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [events, setEvents] = useState<DetailEvent[]>([]);
  const [curve, setCurve] = useState<CurveValue>(null);
  const [curveAt, setCurveAt] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);

  useEffect(() => {
    if (session.phase !== "ready" || !session.studioId) return;
    const headers = counterStudioHeaders(session.studioId);
    let cancelled = false;
    async function load() {
      try {
        const [detailRes, curveRes] = await Promise.all([
          fetch(`/api/roast-batches/${batchId}`, { method: "GET", cache: "no-store", headers }),
          fetch(`/api/roast-batches/${batchId}/curve?latest=1`, {
            method: "GET",
            cache: "no-store",
            headers,
          }),
        ]);
        const detailJson = (await detailRes.json().catch(() => null)) as {
          ok: boolean;
          value?: { events?: DetailEvent[]; updatedAt?: string };
          error?: { message?: string };
        } | null;
        const curveJson = (await curveRes.json().catch(() => null)) as {
          ok: boolean;
          value?: CurveValue;
          error?: { message?: string };
        } | null;
        if (cancelled) return;
        if (isRevokedRead(detailRes.status)) {
          setEvents([]);
          setCurve(null);
          setCurveAt(null);
          setFetchedAt(null);
          setDetailError(detailJson?.error?.message ?? "当前身份不能再查看这条批次");
          return;
        }
        if (!detailRes.ok || detailJson?.ok !== true) {
          setDetailError(detailJson?.error?.message ?? (detailJson == null ? "批次响应无法读取，请稍后重试。" : "这条批次现在读不到。"));
          return;
        }
        setDetailError(null);
        setEvents(detailJson.value?.events ?? []);
        if (!curveRes.ok || curveJson?.ok !== true) {
          setCurveError(curveJson?.error?.message ?? "曲线这次没有读到。");
        } else {
          setCurveError(null);
          setCurve(curveJson.value ?? null);
          setCurveAt(
            curveJson.value && typeof curveJson.value.updatedAt === "string"
              ? curveJson.value.updatedAt
              : null,
          );
        }
        setFetchedAt(new Date().toISOString());
      } catch {
        if (!cancelled) setDetailError("网络断开，这条批次没有刷新。");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), TABLET_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [batchId, session.phase, session.studioId, reloadKey]);

  const reading = latestSampleReading(curve?.samples);
  const sampleCount = curve?.samples?.length ?? 0;
  const hasSuccess = fetchedAt !== null;
  const headline = detailHeadline({
    loadingWithoutData: loading && !hasSuccess,
    failedWithoutData: Boolean(detailError) && !hasSuccess,
    hasCurve: sampleCount > 0,
    curveFailed: Boolean(curveError),
  });
  const curveView = curveSurface({
    detailVisible: hasSuccess,
    curveFailed: Boolean(curveError),
    sampleCount,
  });
  const eventsView = eventSurface({
    detailVisible: hasSuccess,
    eventCount: events.length,
  });
  const showDetailError = showInitialError({
    loading,
    hasSuccess,
    hasError: Boolean(detailError),
  });
  const toolbar =
    headline === "loading"
      ? "正在读取这条批次。"
      : headline === "failed"
        ? "这次没有读到批次。"
        : headline === "curve-error"
          ? `上次读到 ${formatTabletTime(fetchedAt)}。曲线这次没有读到。`
          : headline === "curve-kept"
            ? `上次读到 ${formatTabletTime(fetchedAt)}。曲线这次没有刷新，下面仍是上次的曲线记录 ${formatTabletTime(curveAt)}。`
            : headline === "curve"
              ? `定时刷新。上次读到 ${formatTabletTime(fetchedAt)}，曲线记录 ${formatTabletTime(curveAt)}。`
              : `定时刷新。上次读到 ${formatTabletTime(fetchedAt)}。这条批次没有曲线。`;

  return (
    <TabletGate>
      <Toolbar title="批次详情" description={toolbar} />
      {loading && !hasSuccess ? <TabletSkeleton /> : null}
      {showDetailError ? (
        <section className="flex flex-col gap-3">
          <TabletAlert tone="danger" title="批次不可用" body={detailError ?? "这条批次现在读不到。"} />
          <button
            type="button"
            className="min-h-11 rounded-lg border border-border bg-bg-elevated"
            onClick={() => {
              if (!hasSuccess) {
                setDetailError(null);
                setLoading(true);
              }
              setReloadKey((value) => value + 1);
            }}
          >
            重新读取
          </button>
        </section>
      ) : null}
      {curveView === "error" ? (
        <TabletAlert
          tone="danger"
          title="曲线没有读到"
          body={curveError ?? "曲线这次没有读到。这不是空曲线。"}
        />
      ) : null}
      {curveView === "chart" && reading && curve?.samples ? (
        <>
          {curveError ? (
            <TabletAlert tone="warning" title="曲线没有刷新" body={curveError} />
          ) : null}
          <div className="grid grid-cols-2 gap-[var(--tablet-gap)]">
            <MetricBlock label="BT" value={formatTemp(reading.btC)} unit="°C" />
            <MetricBlock label="ET" value={formatTemp(reading.etC)} unit="°C" />
          </div>
          <CurveChart
            samples={curve.samples}
            rorPoints={curve.rorPoints ?? []}
            events={curve.importedEvents ?? []}
            compact
          />
        </>
      ) : null}
      {curveView === "empty" ? (
        <TabletEmpty
          title="没有可信曲线"
          description="云端还没有这条批次的曲线。这里不显示炉温。"
        />
      ) : null}
      {eventsView === "hidden" ? null : (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-medium">事件</h2>
          {eventsView === "empty" ? (
            <TabletEmpty title="没有事件" description="这条批次还没有事件。" />
          ) : (
            <ol className="flex flex-col border border-border">
              {events.map((event) => (
                <li
                  key={event.id}
                  className="flex min-h-11 items-center justify-between border-b border-border px-3 last:border-b-0"
                >
                  <span>{EVENT_LABEL[event.eventType] ?? event.eventType}</span>
                  <span className="font-num tabular-nums text-sm text-text-secondary">
                    {formatTabletTime(event.occurredAt)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </TabletGate>
  );
}

type GreenRow = { id: string; code: string; name: string; grams: number };
type RoastedRow = { id: string; code: string; batchCode: string; grams: number };

function formatTemp(value: number | null) {
  if (value == null || Number.isNaN(value)) return "—";
  return String(Math.round(value));
}

function sumBalances(value: unknown) {
  if (!value || typeof value !== "object") return 0;
  const balances = (value as { balances?: Array<{ onHandGrams?: number }> }).balances;
  if (!Array.isArray(balances)) return 0;
  return balances.reduce((sum, row) => sum + (Number(row.onHandGrams) || 0), 0);
}

export function TabletInventory() {
  const session = useTabletSession();
  const [green, setGreen] = useState<GreenRow[]>([]);
  const [roasted, setRoasted] = useState<RoastedRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (session.phase !== "ready" || !session.studioId) return;
    const headers = counterStudioHeaders(session.studioId);
    let cancelled = false;
    async function load() {
      try {
        const [greenRes, roastedRes] = await Promise.all([
          fetch("/api/green-bean-lots", { method: "GET", cache: "no-store", headers }),
          fetch("/api/roasted-lots", { method: "GET", cache: "no-store", headers }),
        ]);
        const greenJson = (await greenRes.json()) as { ok: boolean; value?: unknown[] };
        const roastedJson = (await roastedRes.json()) as { ok: boolean; value?: unknown[] };
        if (cancelled) return;
        if (
          isRevokedRead(greenRes.status) ||
          isRevokedRead(roastedRes.status)
        ) {
          setGreen([]);
          setRoasted([]);
          setFetchedAt(null);
          setError("当前身份不能再查看这些库存");
          return;
        }
        if (!greenRes.ok || !greenJson.ok || !roastedRes.ok || !roastedJson.ok) {
          setError("库存读取失败");
          return;
        }
        setGreen(
          (greenJson.value ?? []).flatMap((row) => {
            if (!row || typeof row !== "object") return [];
            const item = row as Record<string, unknown>;
            if (typeof item.id !== "string") return [];
            return [
              {
                id: item.id,
                code:
                  typeof item.supplierLotCode === "string"
                    ? item.supplierLotCode
                    : item.id,
                name: typeof item.profileName === "string" ? item.profileName : "生豆",
                grams: sumBalances(item),
              },
            ];
          }),
        );
        setRoasted(
          (roastedJson.value ?? []).flatMap((row) => {
            if (!row || typeof row !== "object") return [];
            const item = row as Record<string, unknown>;
            if (typeof item.id !== "string") return [];
            return [
              {
                id: item.id,
                code: typeof item.lotCode === "string" ? item.lotCode : item.id,
                batchCode:
                  typeof item.roastBatchCode === "string" ? item.roastBatchCode : "",
                grams: typeof item.onHandGrams === "number" ? item.onHandGrams : 0,
              },
            ];
          }),
        );
        setError(null);
        setFetchedAt(new Date().toISOString());
      } catch {
        if (!cancelled) setError("网络断开，库存未能刷新");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), TABLET_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [session.phase, session.studioId, reloadKey]);

  const hasSuccess = fetchedAt !== null;
  const greenView = listSurface({
    loading,
    failed: Boolean(error),
    hasSuccess,
    count: green.length,
  });
  const roastedView = listSurface({
    loading,
    failed: Boolean(error),
    hasSuccess,
    count: roasted.length,
  });

  return (
    <TabletGate>
      <Toolbar
        title="库存"
        description={
          hasSuccess
            ? `只读。上次读到 ${formatTabletTime(fetchedAt)}。`
            : loading
              ? "正在读取库存。"
              : "这次没有读到库存。"
        }
      />
      {greenView === "loading" ? <TabletSkeleton /> : null}
      {showInitialError({ loading, hasSuccess, hasError: Boolean(error) }) ? (
        <section className="flex flex-col gap-3">
          <TabletAlert tone="danger" title="库存不可用" body={error ?? "库存读取失败"} />
          <button
            type="button"
            className="min-h-11 rounded-lg border border-border bg-bg-elevated"
            onClick={() => {
              if (!hasSuccess) {
                setError(null);
                setLoading(true);
              }
              setReloadKey((value) => value + 1);
            }}
          >
            重新读取
          </button>
        </section>
      ) : null}
      {greenView === "empty" || greenView === "ready" ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-medium">生豆</h2>
          {greenView === "empty" ? (
            <TabletEmpty title="没有生豆" description="当前工作室没有可读的生豆。" />
          ) : (
            <ul className="border border-border bg-bg-elevated">
              {green.map((row) => (
                <li
                  key={row.id}
                  className="flex min-h-11 items-center justify-between border-b border-border px-3 last:border-b-0"
                >
                  <span>
                    {row.code} · {row.name}
                  </span>
                  <span className="font-num tabular-nums">{row.grams} g</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
      {roastedView === "empty" || roastedView === "ready" ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-medium">熟豆</h2>
          {roastedView === "empty" ? (
            <TabletEmpty title="没有熟豆" description="当前工作室没有可读的熟豆。" />
          ) : (
            <ul className="border border-border bg-bg-elevated">
              {roasted.map((row) => (
                <li
                  key={row.id}
                  className="flex min-h-11 items-center justify-between border-b border-border px-3 last:border-b-0"
                >
                  <span>
                    {row.code}
                    {row.batchCode ? ` · ${row.batchCode}` : ""}
                  </span>
                  <span className="font-num tabular-nums">{row.grams} g</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </TabletGate>
  );
}


export function TabletRoast() {
  const session = useTabletSession();
  const groups = partitionBatches(session.batches);
  return (
    <TabletGate>
      <div className="tablet-ops-page">
        <Toolbar title="烘焙操作" description="从生豆计划、领料、烘焙事件到重量确认，进入现有批次业务流程。" />
        <section className="tablet-ops-panel">
          <h2>新建烘焙</h2>
          <p className="text-sm text-text-secondary">选择生豆批次、仓位和计划投豆量。创建草稿不扣库存；确认领料后才会扣减已放行可用量。</p>
          <Link href="/tablet/roast/new" className={cn(buttonVariants({ size: "lg" }), "min-h-12 w-full")}>新建烘焙计划</Link>
        </section>
        <section className="tablet-ops-panel">
          <h2>进行中 · {groups.inProgress.length} 炉</h2>
          {groups.inProgress.length ? (
            <ul className="tablet-ops-list">
              {groups.inProgress.map((batch) => (
                <li key={batch.id}>
                  <span><strong>{batch.batchCode}</strong><small>{STATUS_LABEL[batch.status] ?? batch.status} · {formatTabletTime(batch.updatedAt)}</small></span>
                  <Link href={`/tablet/roast/${batch.id}`} className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}>继续操作</Link>
                </li>
              ))}
            </ul>
          ) : <TabletEmpty title="暂无进行中的烘焙" description="创建计划后，批次会出现在这里。" />}
        </section>
        <section className="tablet-ops-panel">
          <h2>最近批次</h2>
          {groups.history.length ? (
            <ul className="tablet-ops-list">
              {groups.history.slice(0, 8).map((batch) => (
                <li key={batch.id}>
                  <span><strong>{batch.batchCode}</strong><small>{STATUS_LABEL[batch.status] ?? batch.status} · {formatTabletTime(batch.updatedAt)}</small></span>
                  <Link href={`/tablet/roast/${batch.id}`} className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}>查看</Link>
                </li>
              ))}
            </ul>
          ) : <TabletEmpty title="暂无历史批次" description="完成的烘焙记录会保留在这里。" />}
        </section>
      </div>
    </TabletGate>
  );
}

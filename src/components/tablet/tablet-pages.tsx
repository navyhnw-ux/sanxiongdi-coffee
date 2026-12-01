"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CurveChart } from "@/components/curve/curve-chart";
import type { RoastEvent, RoRPoint, RoastSample } from "@/domain/types";
import { MetricBlock } from "@/components/ui/metric-block";
import { Toolbar } from "@/components/ui/toolbar";
import {
  latestSampleReading,
  partitionBatches,
  TABLET_POLL_MS,
} from "@/lib/tablet-follow";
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
    <section className="flex flex-col gap-2">
      <h2 className="text-base font-medium">{title}</h2>
      {rows.length === 0 ? (
        <TabletEmpty title="没有批次" description="这一组目前是空的。" />
      ) : (
        <ul className="border border-border bg-bg-elevated">
          {rows.map((row) => (
            <li key={row.id} className="border-b border-border last:border-b-0">
              <Link
                href={`/tablet/batches/${row.id}`}
                className="flex min-h-11 items-center justify-between gap-3 px-3"
              >
                <span className="font-medium">{row.batchCode}</span>
                <span className="text-sm text-text-secondary">
                  {STATUS_LABEL[row.status] ?? row.status}
                  <span className="ml-3 tabular-nums">{formatTabletTime(row.updatedAt)}</span>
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
  const groups = partitionBatches(session.batches);
  return (
    <TabletGate>
      <Toolbar
        title="跟随"
        description="查看已同步的批次和库存。定时刷新，不是机台直连。"
      />
      <MetricBlock label="进行中" value={String(groups.inProgress.length)} unit="炉" />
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
    if (session.phase !== "ready") return;
    let cancelled = false;
    async function load() {
      try {
        const [detailRes, curveRes] = await Promise.all([
          fetch(`/api/roast-batches/${batchId}`, { method: "GET", cache: "no-store" }),
          fetch(`/api/roast-batches/${batchId}/curve?latest=1`, {
            method: "GET",
            cache: "no-store",
          }),
        ]);
        const detailJson = (await detailRes.json().catch(() => ({
          ok: false,
          error: { message: "批次响应无法解析，请稍后重试。" },
        }))) as {
          ok: boolean;
          value?: { events?: DetailEvent[]; updatedAt?: string };
          error?: { message?: string };
        };
        const curveJson = (await curveRes.json().catch(() => ({
          ok: false,
          error: { message: "曲线响应无法解析。" },
        }))) as {
          ok: boolean;
          value?: CurveValue;
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!detailRes.ok || !detailJson.ok) {
          setDetailError(detailJson.error?.message ?? "这条批次现在读不到。");
          setEvents([]);
          setCurve(null);
          return;
        }
        setDetailError(null);
        setEvents(detailJson.value?.events ?? []);
        if (!curveRes.ok || !curveJson.ok) {
          setCurveError(curveJson.error?.message ?? "曲线读取失败，请稍后重试。");
        } else {
          setCurveError(null);
          setCurve(curveJson.value ?? null);
          setCurveAt(curveJson.value?.updatedAt ?? null);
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
  }, [batchId, session.phase, reloadKey]);

  const reading = latestSampleReading(curve?.samples);
  const hasCurve = Boolean(reading && curve?.samples?.length);

  return (
    <TabletGate>
      <Toolbar
        title="批次详情"
        description={
          hasCurve
            ? `定时刷新。上次成功读取 ${formatTabletTime(fetchedAt)}，曲线数据时间 ${formatTabletTime(curveAt)}。`
            : `定时刷新。上次成功读取 ${formatTabletTime(fetchedAt)}。`
        }
      />
      {loading && !fetchedAt ? <TabletSkeleton /> : null}
      {!loading && detailError ? (
        <section className="flex flex-col gap-3">
          <TabletAlert tone="danger" title="批次不可用" body={detailError} />
          <button
            type="button"
            className="min-h-11 rounded-lg border border-border bg-bg-elevated"
            onClick={() => {
              setLoading(true);
              setReloadKey((value) => value + 1);
            }}
          >
            重新读取
          </button>
        </section>
      ) : null}
      {!loading && !detailError && curveError ? (
        <TabletAlert tone="danger" title="曲线读取失败" body={curveError} />
      ) : null}
      {!loading && !detailError && !curveError && reading && curve?.samples?.length ? (
        <>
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
      {!loading && !detailError && !curveError && !hasCurve ? (
        <TabletEmpty
          title="没有可信曲线"
          description="云端当前没有这条批次的有效曲线采样。这里不显示炉温。"
        />
      ) : null}
      {!loading && !detailError ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-medium">事件</h2>
        {events.length === 0 ? (
          <TabletEmpty title="没有事件" description="这条批次还没有已同步的事件。" />
        ) : (
          <ol className="flex flex-col border border-border">
            {events.map((event) => (
              <li
                key={event.id}
                className="flex min-h-11 items-center justify-between border-b border-border px-3 last:border-b-0"
              >
                <span>{EVENT_LABEL[event.eventType] ?? event.eventType}</span>
                <span className="tabular-nums text-sm text-text-secondary">
                  {formatTabletTime(event.occurredAt)}
                </span>
              </li>
            ))}
          </ol>
        )}
        </section>
      ) : null}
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
    if (session.phase !== "ready") return;
    let cancelled = false;
    async function load() {
      try {
        const [greenRes, roastedRes] = await Promise.all([
          fetch("/api/green-bean-lots", { method: "GET", cache: "no-store" }),
          fetch("/api/roasted-lots", { method: "GET", cache: "no-store" }),
        ]);
        const [greenJson, roastedJson] = await Promise.all([
          greenRes.json().catch(() => ({ ok: false })),
          roastedRes.json().catch(() => ({ ok: false })),
        ]) as Array<{ ok: boolean; value?: unknown[] }>;
        if (cancelled) return;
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
  }, [session.phase, reloadKey]);

  return (
    <TabletGate>
      <Toolbar
        title="库存"
        description={`只读。上次读到 ${formatTabletTime(fetchedAt)}。`}
      />
      {error ? (
        <section className="flex flex-col gap-3">
          <TabletAlert tone="danger" title="库存不可用" body={error} />
          <button
            type="button"
            className="min-h-11 rounded-lg border border-border bg-bg-elevated"
            onClick={() => setReloadKey((value) => value + 1)}
          >
            重新读取
          </button>
        </section>
      ) : null}
      {loading && !fetchedAt ? <TabletSkeleton /> : null}
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-medium">生豆</h2>
        {loading && !fetchedAt ? null : error ? null : green.length === 0 ? (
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
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-medium">熟豆</h2>
        {loading && !fetchedAt ? null : error ? null : roasted.length === 0 ? (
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
    </TabletGate>
  );
}

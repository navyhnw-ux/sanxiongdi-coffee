"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CurveChart } from "@/components/curve/curve-chart";
import type { RoastEvent, RoRPoint, RoastSample } from "@/domain/types";
import {
  latestSampleReading,
  newestUpdatedAt,
  partitionBatches,
  TABLET_POLL_MS,
} from "@/lib/tablet-follow";
import { formatTabletTime, TabletNotice } from "./tablet-states";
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
        <TabletNotice title="没有批次" body="这一组目前是空的。" />
      ) : (
        <ul className="flex flex-col border border-border">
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
      <p className="text-sm text-text-secondary">
        只读跟随。温度来自云端已写入的曲线快照，不连接烘豆机，也没有写入口。
      </p>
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
        const detailJson = (await detailRes.json()) as {
          ok: boolean;
          value?: { events?: DetailEvent[]; updatedAt?: string };
          error?: { message?: string };
        };
        const curveJson = (await curveRes.json()) as {
          ok: boolean;
          value?: CurveValue;
          error?: { message?: string };
        };
        if (cancelled) return;
        if (!detailRes.ok || !detailJson.ok) {
          setDetailError(detailJson.error?.message ?? "批次不可读");
          setEvents([]);
          setCurve(null);
          return;
        }
        setDetailError(null);
        setEvents(detailJson.value?.events ?? []);
        setCurve(curveRes.ok && curveJson.ok ? curveJson.value ?? null : null);
        setCurveAt(curveJson.value?.updatedAt ?? detailJson.value?.updatedAt ?? null);
        setFetchedAt(new Date().toISOString());
      } catch {
        if (!cancelled) setDetailError("网络断开，未能刷新这条批次");
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), TABLET_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [batchId, session.phase]);

  const reading = latestSampleReading(curve?.samples);
  const dataAt = newestUpdatedAt([curveAt, fetchedAt]);

  return (
    <TabletGate>
      <p className="text-xs text-text-tertiary">
        本页定时刷新。最后成功请求 {formatTabletTime(fetchedAt)} · 曲线更新{" "}
        <span className="tabular-nums">{formatTabletTime(dataAt)}</span>
      </p>
      {detailError ? (
        <TabletNotice title="批次不可用" body={detailError} tone="danger" />
      ) : null}
      <section className="grid grid-cols-2 gap-[var(--tablet-gap)]">
        <div className="border border-border bg-bg-elevated px-3 py-3">
          <p className="text-xs text-text-tertiary">BT</p>
          <p className="text-2xl tabular-nums">{reading?.btC ?? "—"}</p>
        </div>
        <div className="border border-border bg-bg-elevated px-3 py-3">
          <p className="text-xs text-text-tertiary">ET</p>
          <p className="text-2xl tabular-nums">{reading?.etC ?? "—"}</p>
        </div>
      </section>
      {reading && curve?.samples?.length ? (
        <CurveChart
          samples={curve.samples}
          rorPoints={curve.rorPoints ?? []}
          events={curve.importedEvents ?? []}
          compact
        />
      ) : (
        <TabletNotice
          title="没有可信曲线"
          body="云端还没有这条批次的曲线快照。这里不显示伪造的实时炉温。"
        />
      )}
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-medium">事件</h2>
        {events.length === 0 ? (
          <TabletNotice title="没有事件" body="这条批次还没有已写入云端的事件。" />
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
    </TabletGate>
  );
}

type GreenRow = { id: string; code: string; name: string; grams: number };
type RoastedRow = { id: string; code: string; batchCode: string; grams: number };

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
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);

  useEffect(() => {
    if (session.phase !== "ready") return;
    let cancelled = false;
    async function load() {
      try {
        const [greenRes, roastedRes] = await Promise.all([
          fetch("/api/green-bean-lots", { method: "GET", cache: "no-store" }),
          fetch("/api/roasted-lots", { method: "GET", cache: "no-store" }),
        ]);
        const greenJson = (await greenRes.json()) as { ok: boolean; value?: unknown[] };
        const roastedJson = (await roastedRes.json()) as { ok: boolean; value?: unknown[] };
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
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), TABLET_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [session.phase]);

  return (
    <TabletGate>
      <p className="text-xs text-text-tertiary">
        只读库存。最后成功请求 <span className="tabular-nums">{formatTabletTime(fetchedAt)}</span>
      </p>
      {error ? <TabletNotice title="库存不可用" body={error} tone="danger" /> : null}
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-medium">生豆</h2>
        {green.length === 0 ? (
          <TabletNotice title="没有生豆" body="当前工作室没有可读的生豆批次。" />
        ) : (
          <ul className="flex flex-col border border-border">
            {green.map((row) => (
              <li
                key={row.id}
                className="flex min-h-11 items-center justify-between border-b border-border px-3 last:border-b-0"
              >
                <span>
                  {row.code} · {row.name}
                </span>
                <span className="tabular-nums">{row.grams} g</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-medium">熟豆</h2>
        {roasted.length === 0 ? (
          <TabletNotice title="没有熟豆" body="当前工作室没有可读的熟豆批次。" />
        ) : (
          <ul className="flex flex-col border border-border">
            {roasted.map((row) => (
              <li
                key={row.id}
                className="flex min-h-11 items-center justify-between border-b border-border px-3 last:border-b-0"
              >
                <span>
                  {row.code}
                  {row.batchCode ? ` · ${row.batchCode}` : ""}
                </span>
                <span className="tabular-nums">{row.grams} g</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </TabletGate>
  );
}

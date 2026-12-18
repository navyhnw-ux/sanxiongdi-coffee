"use client";

import { counterStudioHeaders } from "@/lib/tablet-counter";

import { useEffect, useState } from "react";
import { createStableIdempotencyKey } from "@/lib/idempotency-key";
import { explainDomainError } from "@/lib/domain-errors";
import { canSettleCounter } from "@/lib/tablet-scene";
import { TabletAlert } from "./tablet-states";
import { TabletButton } from "./ui/tablet-controls";
import { useTabletSession } from "./tablet-session";

type Lot = { id: string; code: string };
type Place = { id: string; name: string };

function issueKey(batchId: string) {
  const storageKey = `tablet-issue-${batchId}`;
  try {
    const existing = sessionStorage.getItem(storageKey);
    if (existing) return existing;
    const created = createStableIdempotencyKey("tablet-issue");
    sessionStorage.setItem(storageKey, created);
    return created;
  } catch {
    return createStableIdempotencyKey("tablet-issue");
  }
}

export function TabletStockDesk() {
  const session = useTabletSession();
  const [lots, setLots] = useState<Lot[]>([]);
  const [places, setPlaces] = useState<Place[]>([]);
  const [lotId, setLotId] = useState("");
  const [placeId, setPlaceId] = useState("");
  const [grams, setGrams] = useState("1000");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [receiptKey, setReceiptKey] = useState(() => createStableIdempotencyKey("tablet-receipt"));
  const { studioId } = session;
  const canWrite = session.canUse("coreWrite") && canSettleCounter(session.role) && session.phase === "ready" && session.online;
  const ready = session.batches.filter((batch) => batch.status === "ready");

  useEffect(() => {
    if (session.phase !== "ready" || !studioId) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const [lotRes, placeRes] = await Promise.all([
          fetch("/api/green-bean-lots", { signal: controller.signal, cache: "no-store", headers: counterStudioHeaders(studioId) }),
          fetch("/api/locations", { signal: controller.signal, cache: "no-store", headers: counterStudioHeaders(studioId) }),
        ]);
        const lotBody = (await lotRes.json()) as { ok?: boolean; value?: unknown[] };
        const placeBody = (await placeRes.json()) as { ok?: boolean; value?: unknown[] };
        if (!lotRes.ok || !lotBody.ok || !placeRes.ok || !placeBody.ok) {
          setError("生豆或仓位没有读到。入库表单先停用。");
          return;
        }
        const nextLots = (lotBody.value ?? []).flatMap((row) => {
          if (!row || typeof row !== "object") return [];
          const item = row as { id?: string; supplierLotCode?: string };
          if (!item.id) return [];
          return [{ id: item.id, code: item.supplierLotCode || item.id }];
        });
        const nextPlaces = (placeBody.value ?? []).flatMap((row) => {
          if (!row || typeof row !== "object") return [];
          const item = row as { id?: string; name?: string };
          if (!item.id) return [];
          return [{ id: item.id, name: item.name || item.id }];
        });
        setLots(nextLots);
        setPlaces(nextPlaces);
        setLotId(nextLots[0]?.id ?? "");
        setPlaceId(nextPlaces[0]?.id ?? "");
        setError(null);
      } catch {
        if (!controller.signal.aborted) setError("网络断开，仓位没有刷新。");
      }
    })();
    return () => controller.abort();
  }, [session.phase, studioId]);

  async function issue(batchId: string) {
    if (!studioId || !canWrite || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/roast-batches/${batchId}/issue`, {
        method: "POST",
        headers: counterStudioHeaders(studioId, { "content-type": "application/json" }),
        body: JSON.stringify({ idempotencyKey: issueKey(batchId) }),
      });
      const body = (await response.json()) as { ok?: boolean; error?: { code?: string; message?: string } };
      if (!response.ok || !body.ok) {
        setError(explainDomainError(body.error?.code, body.error?.message) || "领料没有完成。库存未按成功处理。");
        return;
      }
      setMessage("领料已提交。请回到生产页核对批次，不要重复点击。");
      await session.refresh();
    } catch {
      setError("网络断开，领料结果未确认。请先刷新批次，不要换一个新的请求号。");
    } finally {
      setBusy(false);
    }
  }

  async function receive() {
    if (!studioId || !canWrite || busy || !lotId || !placeId) return;
    const quantity = Number(grams);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setError("入库克数须为正整数。");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/goods-receipts", {
        method: "POST",
        headers: counterStudioHeaders(studioId, { "content-type": "application/json" }),
        body: JSON.stringify({
          action: "draft_and_post",
          idempotencyKey: receiptKey,
          notes: "平板入库",
          lines: [{ greenBeanLotId: lotId, locationId: placeId, quantityGrams: quantity, qualityStatus: "pending" }],
        }),
      });
      const body = (await response.json()) as { ok?: boolean; error?: { code?: string; message?: string } };
      if (!response.ok || !body.ok) {
        setError(explainDomainError(body.error?.code, body.error?.message) || "入库没有过账。");
        return;
      }
      setMessage("入库已提交，质量状态为待检。成本仍由原库存服务计算。");
      setReceiptKey(createStableIdempotencyKey("tablet-receipt"));
    } catch {
      setError("网络断开，入库结果未确认。请先核对库存流水，不要立刻再提交。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="tablet-ops-page">
      <section className="tablet-ops-panel">
        <h1 className="text-lg font-medium">领料</h1>
        <p className="text-sm text-text-secondary">只对待烘批次调用现有领料接口。同一批次重复点击沿用原请求号。</p>
        {ready.length === 0 ? <p>没有待烘批次。</p> : (
          <ul>
            {ready.map((batch) => (
              <li key={batch.id} className="tablet-pay-line">
                <span className="font-num tabular-nums">{batch.batchCode}</span>
                <TabletButton busy={busy} disabled={!canWrite} onClick={() => void issue(batch.id)}>确认领料</TabletButton>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="tablet-ops-panel">
        <h2 className="text-base font-medium">生豆入库</h2>
        <p className="text-sm text-text-secondary">不在这里改成本。克数和仓位交给现有入库接口，初始为待检。</p>
        <select className="min-h-11 border border-border bg-background px-3" value={lotId} onChange={(event) => setLotId(event.target.value)} aria-label="生豆批次">
          {lots.map((lot) => <option key={lot.id} value={lot.id}>{lot.code}</option>)}
        </select>
        <select className="min-h-11 border border-border bg-background px-3" value={placeId} onChange={(event) => setPlaceId(event.target.value)} aria-label="仓位">
          {places.map((place) => <option key={place.id} value={place.id}>{place.name}</option>)}
        </select>
        <input className="min-h-11 border border-border bg-background px-3 tabular-nums" inputMode="numeric" aria-label="入库克数" value={grams} onChange={(event) => setGrams(event.target.value)} />
        <TabletButton tone="primary" busy={busy} disabled={!canWrite || !lotId || !placeId} onClick={() => void receive()}>提交入库</TabletButton>
      </section>
      <p className="text-sm text-text-secondary">成品扣减在称重销售完成，这里不另记账。</p>
      {message ? <TabletAlert tone="info" title="已提交" body={message} /> : null}
      {error ? <TabletAlert tone="danger" title="没有完成" body={error} /> : null}
    </div>
  );
}

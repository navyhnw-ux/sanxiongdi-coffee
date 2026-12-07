"use client";

import { useCallback, useEffect, useState } from "react";
import { nextPublicStage, type PublicStage } from "@/domain/mp/stages";

type CatalogItem = {
  productId: string;
  name: string;
  nameEn: string;
  bakeLevel?: string;
  priceFromText: string;
  offered: boolean;
};

type MerchantOrder = {
  id: string;
  code: string;
  externalStatus: string;
  publicStage: PublicStage;
  totalText: string;
  createdAt: string;
  canShip?: boolean;
  canAdvance?: boolean;
};

type MappingItem = {
  mpSkuId: string;
  productName: string;
  skuName: string;
  priceText: string;
  netWeightGrams: number;
  unitLabel: string;
  mapped: boolean;
};

function fetchDesk(signal?: AbortSignal) {
  async function read<T>(path: string): Promise<{ ok?: boolean; value?: T; error?: { message: string } }> {
    try {
      const response = await fetch(path, { signal });
      return await response.json();
    } catch {
      return { error: { message: "读取失败，请重试" } };
    }
  }

  return Promise.all([
    read<{ items: CatalogItem[] }>("/api/studio/mp-catalog"),
    read<{ items: MerchantOrder[] }>("/api/studio/mp-orders"),
    read<{ items: MappingItem[]; note?: string }>("/api/studio/mp-catalog/mappings"),
  ]);
}

export function PreorderDesk({ mode }: { mode: "web" | "tablet" }) {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [orders, setOrders] = useState<MerchantOrder[]>([]);
  const [mappings, setMappings] = useState<MappingItem[]>([]);
  const [mappingNote, setMappingNote] = useState("");
  const [mpSkuId, setMpSkuId] = useState("");
  const [productId, setProductId] = useState("");
  const [skuId, setSkuId] = useState("");
  const [shippingOrderId, setShippingOrderId] = useState("");
  const [loading, setLoading] = useState(true);
  const [carrierName, setCarrierName] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const touch = mode === "tablet" ? "min-h-11 text-base" : "min-h-9 text-sm";

  const applyDesk = useCallback(([catalog, orderData, mapping]: Awaited<ReturnType<typeof fetchDesk>>) => {
    setItems(catalog.value?.items ?? []);
    setOrders(orderData.value?.items ?? []);
    setMappings(mapping.value?.items ?? []);
    setMappingNote(mapping.value?.note ?? mapping.error?.message ?? "");
    setMpSkuId((current) => current || mapping.value?.items[0]?.mpSkuId || "");
    setError([orderData, catalog].find((result) => !result.ok)?.error?.message ??
      (!orderData.ok || !catalog.ok ? "工作台读取失败" : ""));
    setLoading(false);
  }, []);

  async function load() {
    setLoading(true);
    applyDesk(await fetchDesk());
  }

  useEffect(() => {
    const controller = new AbortController();
    void fetchDesk(controller.signal).then((data) => {
      if (!controller.signal.aborted) applyDesk(data);
    });
    return () => controller.abort();
  }, [applyDesk]);

  async function setOffered(productId: string, offered: boolean) {
    setPending(productId);
    setError("");
    try {
      const response = await fetch("/api/studio/mp-catalog", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ productId, offered }),
      });
      const body = (await response.json()) as { ok?: boolean; error?: { message: string } };
      if (!response.ok || !body.ok) {
        setError(body.error?.message || "豆单更新失败");
        return;
      }
      await load();
    } catch {
      setError("暂未确认保存结果，请刷新工作台核对。");
    } finally {
      setPending("");
    }
  }

  async function advance(order: MerchantOrder) {
    const stage = nextPublicStage(order.publicStage);
    if (!stage) return;
    setPending(order.id);
    setError("");
    try {
      const response = await fetch(`/api/studio/mp-orders/${encodeURIComponent(order.id)}/progress`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ stage }),
      });
      const body = (await response.json()) as { ok?: boolean; error?: { message: string } };
      if (!response.ok || !body.ok) {
        setError(body.error?.message || "进度更新失败");
        return;
      }
      await load();
    } catch {
      setError("暂未确认接单结果，请重试。");
    } finally {
      setPending("");
    }
  }

  async function bindSku() {
    setPending("mapping");
    setError("");
    try {
      const response = await fetch("/api/studio/mp-catalog/mappings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mpSkuId, productId, skuId }),
      });
      const body = (await response.json()) as { ok?: boolean; error?: { message: string } };
      if (!response.ok || !body.ok) {
        setError(body.error?.message || "映射没有保存");
        return;
      }
      setProductId("");
      setSkuId("");
      await load();
    } catch {
      setError("暂未确认保存结果，请刷新工作台核对。");
    } finally {
      setPending("");
    }
  }

  async function ship(orderId: string) {
    setPending(orderId);
    setError("");
    try {
      const shipment = { carrierName: carrierName.trim(), trackingNumber: trackingNumber.trim() };
      // Stable across a reload or lost response for the same order and parcel.
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([orderId, shipment])));
      const key = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
      const response = await fetch(`/api/studio/mp-orders/${encodeURIComponent(orderId)}/ship`, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": `ship_${key}` },
        body: JSON.stringify(shipment),
      });
      const body = (await response.json()) as { ok?: boolean; error?: { message: string } };
      if (!response.ok || !body.ok) {
        setError(body.error?.message || "发货失败");
        return;
      }
      setShippingOrderId("");
      setCarrierName("");
      setTrackingNumber("");
      await load();
    } catch {
      setError("暂未确认发货结果，请保留原承运商和运单号后重试。");
    } finally {
      setPending("");
    }
  }

  return (
    <div className={mode === "tablet" ? "mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-6" : "flex flex-col gap-6"}>
      <header className="flex flex-col gap-1">
        <p className="text-xs tracking-wide text-brand-brown">预烘焙订单</p>
        <h1 className="font-display text-2xl text-primary">{mode === "tablet" ? "平板 · 豆单与进度" : "豆单与进度"}</h1>
        <p className="text-sm text-text-secondary">查看预烘焙订单、确认接单并按预留库存发货。</p>
      </header>
      <div className="flex items-center gap-3">
        <button className={`${touch} border border-border px-3 text-primary`} type="button"
          disabled={loading || Boolean(pending)} onClick={() => void load()}>
          {loading ? "正在读取…" : "刷新工作台"}
        </button>
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      </div>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm text-text-secondary">豆单</h2>
        <ul className="divide-y divide-border border border-border">
          {items.map((item) => (
            <li key={item.productId} className="flex items-center justify-between gap-4 px-3 py-3">
              <div>
                <p className="text-foreground">{item.name}</p>
                <p className="text-xs text-text-secondary">
                  {item.nameEn}
                  {item.bakeLevel ? ` · ${item.bakeLevel}` : ""} · {item.priceFromText} 起
                </p>
              </div>
              <button
                type="button"
                className={`${touch} border border-border px-3 text-primary`}
                disabled={loading || Boolean(pending)}
                onClick={() => void setOffered(item.productId, !item.offered)}
              >
                {item.offered ? "接受下单" : "暂不接受"}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm text-text-secondary">进度</h2>
        {orders.length === 0 && !error && !loading ? <p className="text-sm text-text-secondary">还没有预烘焙订单。</p> : null}
        <ul className="divide-y divide-border border border-border">
          {orders.map((order) => {
            const next = order.canAdvance === false ? null : nextPublicStage(order.publicStage);
            return (
              <li key={order.id} className="flex flex-col gap-3 px-3 py-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="tabular-nums text-foreground">{order.code}</p>
                    <p className="text-xs text-text-secondary">
                      {order.externalStatus} · {order.totalText}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    {next ? (
                      <button
                        type="button"
                        className={`${touch} bg-primary px-3 text-primary-foreground`}
                        disabled={loading || Boolean(pending)}
                        onClick={() => void advance(order)}
                      >
                        {pending === order.id ? "处理中" : `推进到${next}`}
                      </button>
                    ) : null}
                    {order.canShip && shippingOrderId !== order.id ? (
                      <button
                        type="button"
                        className={`${touch} border border-border px-3 text-primary`}
                        disabled={loading || Boolean(pending)}
                        onClick={() => {
                          setShippingOrderId(order.id);
                          setCarrierName("");
                          setTrackingNumber("");
                        }}
                      >
                        填写发货信息
                      </button>
                    ) : null}
                  </div>
                </div>
                {order.canShip && shippingOrderId === order.id ? (
                  <form className="flex flex-wrap items-end gap-2 border-t border-border pt-3"
                    onSubmit={(event) => { event.preventDefault(); void ship(order.id); }}>
                    <label className="flex flex-col gap-1 text-sm">
                      承运商
                      <input className={`${touch} w-full border border-border bg-background px-3`}
                        required disabled={Boolean(pending)} value={carrierName}
                        onChange={(event) => setCarrierName(event.target.value)} />
                    </label>
                    <label className="flex flex-col gap-1 text-sm">
                      运单号
                      <input className={`${touch} w-full border border-border bg-background px-3`}
                        required disabled={Boolean(pending)} value={trackingNumber}
                        onChange={(event) => setTrackingNumber(event.target.value)} />
                    </label>
                    <button type="submit" className={`${touch} bg-primary px-3 text-primary-foreground`}
                      disabled={loading || Boolean(pending) || !carrierName.trim() || !trackingNumber.trim()}>
                      按预留发货
                    </button>
                    <button type="button" className={`${touch} px-3 text-primary`}
                      disabled={Boolean(pending)} onClick={() => setShippingOrderId("")}>
                      收起
                    </button>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-text-secondary">发货会扣减本单预留的已放行成品。进度按钮只改顾客可见阶段，不扣库存。</p>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm text-text-secondary">规格映射</h2>
        <p className="text-sm text-text-secondary">
          官方价目必须显式对应内部商品和规格编号。名称或克重相同也不会自动配对。未映射的规格不能下单。
        </p>
        {mappingNote ? <p className="text-sm text-warning">{mappingNote}</p> : null}
        <ul className="divide-y divide-border border border-border">
          {mappings.map((item) => (
            <li key={item.mpSkuId} className="flex items-center justify-between gap-4 px-3 py-3">
              <div>
                <p className="text-foreground">{item.productName}</p>
                <p className="text-xs text-text-secondary">
                  {item.skuName} · {item.netWeightGrams}g · {item.priceText}
                </p>
              </div>
              <span className={item.mapped ? "text-xs text-success" : "text-xs text-warning"}>
                {item.mapped ? "已映射" : "未映射"}
              </span>
            </li>
          ))}
        </ul>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs text-text-secondary">
            官方规格
            <select
              className="min-h-11 border border-border bg-background px-3 text-sm text-foreground"
              value={mpSkuId}
              onChange={(event) => setMpSkuId(event.target.value)}
            >
              {mappings.map((item) => (
                <option key={item.mpSkuId} value={item.mpSkuId}>
                  {item.productName} {item.skuName}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-text-secondary">
            内部商品编号
            <input
              className="min-h-11 border border-border bg-background px-3 text-sm"
              value={productId}
              onChange={(event) => setProductId(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-text-secondary">
            内部规格编号
            <input
              className="min-h-11 border border-border bg-background px-3 text-sm"
              value={skuId}
              onChange={(event) => setSkuId(event.target.value)}
            />
          </label>
          <div className="flex items-end">
            <button
              type="button"
              className={`${touch} bg-primary px-3 text-primary-foreground`}
              disabled={loading || Boolean(pending) || !mpSkuId || !productId.trim() || !skuId.trim()}
              onClick={() => void bindSku()}
            >
              {pending === "mapping" ? "保存中" : "保存映射"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

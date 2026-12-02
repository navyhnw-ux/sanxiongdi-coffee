"use client";

import { useEffect, useState } from "react";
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

export function PreorderDesk({ mode }: { mode: "web" | "tablet" }) {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [orders, setOrders] = useState<MerchantOrder[]>([]);
  const [mappings, setMappings] = useState<MappingItem[]>([]);
  const [mappingNote, setMappingNote] = useState("");
  const [mpSkuId, setMpSkuId] = useState("");
  const [productId, setProductId] = useState("");
  const [skuId, setSkuId] = useState("");
  const [carrierName, setCarrierName] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const touch = mode === "tablet" ? "min-h-11 text-base" : "min-h-9 text-sm";

  async function load() {
    setError("");
    const [catalogRes, orderRes, mappingRes] = await Promise.all([
      fetch("/api/studio/mp-catalog"),
      fetch("/api/studio/mp-orders"),
      fetch("/api/studio/mp-catalog/mappings"),
    ]);
    const catalog = (await catalogRes.json()) as { ok?: boolean; value?: { items: CatalogItem[] }; error?: { message: string } };
    const orderBody = (await orderRes.json()) as { ok?: boolean; value?: { items: MerchantOrder[] }; error?: { message: string } };
    const mappingBody = (await mappingRes.json()) as {
      ok?: boolean;
      value?: { items: MappingItem[]; note?: string };
      error?: { message: string };
    };
    if (!catalog.ok || !orderBody.ok || !mappingBody.ok) {
      setError(catalog.error?.message || orderBody.error?.message || mappingBody.error?.message || "读取失败");
      return;
    }
    setItems(catalog.value?.items ?? []);
    setOrders(orderBody.value?.items ?? []);
    setMappings(mappingBody.value?.items ?? []);
    setMappingNote(mappingBody.value?.note ?? "");
    if (!mpSkuId && mappingBody.value?.items[0]) setMpSkuId(mappingBody.value.items[0].mpSkuId);
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [catalogRes, orderRes, mappingRes] = await Promise.all([
        fetch("/api/studio/mp-catalog"),
        fetch("/api/studio/mp-orders"),
        fetch("/api/studio/mp-catalog/mappings"),
      ]);
      if (cancelled) return;
      const catalog = (await catalogRes.json()) as { ok?: boolean; value?: { items: CatalogItem[] }; error?: { message: string } };
      const orderBody = (await orderRes.json()) as { ok?: boolean; value?: { items: MerchantOrder[] }; error?: { message: string } };
      const mappingBody = (await mappingRes.json()) as {
        ok?: boolean;
        value?: { items: MappingItem[]; note?: string };
        error?: { message: string };
      };
      if (!catalog.ok || !orderBody.ok || !mappingBody.ok) {
        setError(catalog.error?.message || orderBody.error?.message || mappingBody.error?.message || "读取失败");
        return;
      }
      setItems(catalog.value?.items ?? []);
      setOrders(orderBody.value?.items ?? []);
      setMappings(mappingBody.value?.items ?? []);
      setMappingNote(mappingBody.value?.note ?? "");
      setMpSkuId((current) => current || mappingBody.value?.items[0]?.mpSkuId || "");
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function setOffered(productId: string, offered: boolean) {
    setPending(productId);
    setError("");
    const response = await fetch("/api/studio/mp-catalog", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ productId, offered }),
    });
    const body = (await response.json()) as { ok?: boolean; error?: { message: string } };
    setPending("");
    if (!body.ok) {
      setError(body.error?.message || "豆单更新失败");
      return;
    }
    await load();
  }

  async function advance(order: MerchantOrder) {
    const stage = nextPublicStage(order.publicStage);
    if (!stage) return;
    setPending(order.id);
    setError("");
    const response = await fetch(`/api/studio/mp-orders/${order.id}/progress`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ stage }),
    });
    const body = (await response.json()) as { ok?: boolean; error?: { message: string } };
    setPending("");
    if (!body.ok) {
      setError(body.error?.message || "进度更新失败");
      return;
    }
    await load();
  }

  async function bindSku() {
    setPending("mapping");
    setError("");
    const response = await fetch("/api/studio/mp-catalog/mappings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mpSkuId, productId, skuId }),
    });
    const body = (await response.json()) as { ok?: boolean; error?: { message: string } };
    setPending("");
    if (!body.ok) {
      setError(body.error?.message || "映射没有保存");
      return;
    }
    setProductId("");
    setSkuId("");
    await load();
  }

  async function ship(orderId: string) {
    setPending(orderId);
    setError("");
    const response = await fetch(`/api/studio/mp-orders/${orderId}/ship`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": `ship_${crypto.randomUUID().replace(/-/g, "")}`,
      },
      body: JSON.stringify({ carrierName, trackingNumber }),
    });
    const body = (await response.json()) as { ok?: boolean; error?: { message: string } };
    setPending("");
    if (!body.ok) {
      setError(body.error?.message || "发货失败");
      return;
    }
    await load();
  }

  return (
    <div className={mode === "tablet" ? "mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-6" : "flex flex-col gap-6"}>
      <header className="flex flex-col gap-1">
        <p className="text-xs tracking-wide text-brand-brown">预烘焙订单</p>
        <h1 className="font-display text-2xl text-primary">{mode === "tablet" ? "平板 · 豆单与进度" : "豆单与进度"}</h1>
        <p className="text-sm text-text-secondary">只改是否接受下单，以及顾客可见的五个阶段。不能改价，也不能填写杯测分数。</p>
      </header>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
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
                disabled={pending === item.productId}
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
        {orders.length === 0 ? <p className="text-sm text-text-secondary">还没有预烘焙订单。</p> : null}
        <ul className="divide-y divide-border border border-border">
          {orders.map((order) => {
            const next = nextPublicStage(order.publicStage);
            return (
              <li key={order.id} className="flex items-center justify-between gap-4 px-3 py-3">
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
                      disabled={pending === order.id}
                      onClick={() => void advance(order)}
                    >
                      {pending === order.id ? "处理中" : `推进到${next}`}
                    </button>
                  ) : (
                    <span className="text-xs text-text-secondary">杯测完成</span>
                  )}
                  {order.canShip ? (
                    <button
                      type="button"
                      className={`${touch} border border-border px-3 text-primary`}
                      disabled={pending === order.id || !carrierName.trim() || !trackingNumber.trim()}
                      onClick={() => void ship(order.id)}
                    >
                      按预留发货
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            className="min-h-11 border border-border bg-background px-3 text-sm"
            placeholder="承运商"
            value={carrierName}
            onChange={(event) => setCarrierName(event.target.value)}
          />
          <input
            className="min-h-11 border border-border bg-background px-3 text-sm"
            placeholder="运单号"
            value={trackingNumber}
            onChange={(event) => setTrackingNumber(event.target.value)}
          />
        </div>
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
              disabled={pending === "mapping" || !mpSkuId || !productId.trim() || !skuId.trim()}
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

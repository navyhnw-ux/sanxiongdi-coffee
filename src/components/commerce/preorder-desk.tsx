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
};

export function PreorderDesk({ mode }: { mode: "web" | "tablet" }) {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [orders, setOrders] = useState<MerchantOrder[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const touch = mode === "tablet" ? "min-h-11 text-base" : "min-h-9 text-sm";

  async function load() {
    setError("");
    const [catalogRes, orderRes] = await Promise.all([
      fetch("/api/studio/mp-catalog"),
      fetch("/api/studio/mp-orders"),
    ]);
    const catalog = (await catalogRes.json()) as { ok?: boolean; value?: { items: CatalogItem[] }; error?: { message: string } };
    const orderBody = (await orderRes.json()) as { ok?: boolean; value?: { items: MerchantOrder[] }; error?: { message: string } };
    if (!catalog.ok || !orderBody.ok) {
      setError(catalog.error?.message || orderBody.error?.message || "读取失败");
      return;
    }
    setItems(catalog.value?.items ?? []);
    setOrders(orderBody.value?.items ?? []);
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [catalogRes, orderRes] = await Promise.all([
        fetch("/api/studio/mp-catalog"),
        fetch("/api/studio/mp-orders"),
      ]);
      if (cancelled) return;
      const catalog = (await catalogRes.json()) as { ok?: boolean; value?: { items: CatalogItem[] }; error?: { message: string } };
      const orderBody = (await orderRes.json()) as { ok?: boolean; value?: { items: MerchantOrder[] }; error?: { message: string } };
      if (!catalog.ok || !orderBody.ok) {
        setError(catalog.error?.message || orderBody.error?.message || "读取失败");
        return;
      }
      setItems(catalog.value?.items ?? []);
      setOrders(orderBody.value?.items ?? []);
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
                {next ? (
                  <button
                    type="button"
                    className={`${touch} bg-primary px-3 text-primary-foreground`}
                    disabled={pending === order.id}
                    onClick={() => void advance(order)}
                  >
                    推进到{next}
                  </button>
                ) : (
                  <span className="text-xs text-text-secondary">杯测完成</span>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

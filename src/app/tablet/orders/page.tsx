"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { TabletGate, useTabletSession } from "@/components/tablet/tablet-session";
import { TabletAlert, TabletEmpty, TabletSkeleton } from "@/components/tablet/tablet-states";
import { COUNTER_PAYMENT_LABEL, COUNTER_PAYMENT_STATUS, counterStudioHeaders } from "@/lib/tablet-counter";
import { canSettleCounter } from "@/lib/tablet-scene";
import { orderStatusLabel, type OrderStatus } from "@/domain/order";
import { DemoBadge } from "@/components/ui/demo-badge";

type OrderRow = {
  id: string;
  code: string;
  status: OrderStatus;
  customerName: string;
  isDemo: boolean;
};

export default function TabletOrdersPage() {
  const session = useTabletSession();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    if (!session.studioId) return;
    const headers = counterStudioHeaders(session.studioId);
    setLoading(true);
    try {
      const response = await fetch("/api/orders", { cache: "no-store", headers });
      const body = (await response.json()) as { ok?: boolean; value?: OrderRow[]; error?: { message?: string } };
      if (!response.ok || !body.ok) {
        setError(body.error?.message || "现场订单没有读到。");
        return;
      }
      setOrders(body.value ?? []);
      setError(null);
    } catch {
      setError("网络断开，现场订单没有刷新。已显示的内容可能不是最新。");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (session.phase !== "ready" || !session.studioId) return;
    const headers = counterStudioHeaders(session.studioId);
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/orders", { signal: controller.signal, cache: "no-store", headers });
        const body = (await response.json()) as { ok?: boolean; value?: OrderRow[]; error?: { message?: string } };
        if (!response.ok || !body.ok) {
          setError(body.error?.message || "现场订单没有读到。");
          return;
        }
        setOrders(body.value ?? []);
        setError(null);
      } catch {
        if (!controller.signal.aborted) setError("网络断开，现场订单没有刷新。");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [session.phase, session.studioId]);

  async function confirm(orderId: string) {
    if (busyId || !session.studioId || !session.canUse("counter")) return;
    const headers = counterStudioHeaders(session.studioId);
    setBusyId(orderId);
    setError(null);
    try {
      const response = await fetch(`/api/tablet/counter/orders/${orderId}/confirm`, { method: "POST", headers });
      const body = (await response.json()) as { ok?: boolean; error?: { message?: string } };
      if (!response.ok || !body.ok) {
        setError(body.error?.message || "确认失败。订单状态没有改成已收款。");
        return;
      }
      await load();
    } catch {
      setError("网络断开，确认结果不明。请刷新后再看，不要重复点击。");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <TabletGate>
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-medium">现场订单</h1>
        <Link href="/tablet/preorders" className="tablet-button">预烘焙发货</Link>
      </div>
      <p className="text-sm text-text-secondary">
        收款保持 {COUNTER_PAYMENT_STATUS} · {COUNTER_PAYMENT_LABEL}。这里不标记支付成功。
      </p>
      {loading ? <TabletSkeleton /> : null}
      {error ? <TabletAlert tone="danger" title="订单" body={error} /> : null}
      {!loading && orders.length === 0 ? (
        <TabletEmpty title="没有现场订单" description="称重销售完成后会出现在这里。" />
      ) : (
        <ul className="border border-border bg-bg-elevated">
          {orders.map((order) => (
            <li key={order.id} className="tablet-pay-line">
              <span>
                <strong className="font-num tabular-nums">{order.code}</strong>
                <span className="ml-2">{order.customerName}</span>
                {order.isDemo ? <DemoBadge /> : null}
              </span>
              <span className="flex items-center gap-2">
                <span>{orderStatusLabel(order.status)}</span>
                {order.status === "draft" && canSettleCounter(session.role) && session.canUse("counter") ? (
                  <button
                    type="button"
                    className="min-h-11 border border-border px-3"
                    disabled={busyId === order.id}
                    onClick={() => void confirm(order.id)}
                  >
                    {busyId === order.id ? "正在确认…" : "确认订单"}
                  </button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      {!loading ? (
        <button type="button" className="min-h-11 border border-border px-3" onClick={() => void load()}>
          重新读取
        </button>
      ) : null}
    </TabletGate>
  );
}

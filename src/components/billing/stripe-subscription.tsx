"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { StripeBinding } from "@/services/billing/stripe-billing";

type Status = { status: string | null; endsAt: string | null; renews: boolean; portalAvailable: boolean; history: NonNullable<StripeBinding["history"]> };
const states: Record<string, string> = { pending: "待支付", paid: "已核对到账", failed: "支付失败",
  ended: "已结束", reversed: "退款或争议", review: "待核对" };

async function stripeRequest(studio: string, action: string, signal?: AbortSignal) {
  return fetch("/api/studio/membership/stripe", {
    method: "POST", headers: { "Content-Type": "application/json", "x-expected-studio-id": studio },
    body: JSON.stringify({ action }), signal,
  });
}

export function StripeSubscription({ studio }: { studio: string }) {
  const [status, setStatus] = useState<Status>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void stripeRequest(studio, "status", controller.signal).then(async response => {
      if (!response.ok) throw Error("unavailable");
      if (!controller.signal.aborted) {
        const data = (await response.json()).value;
        if (!controller.signal.aborted) setStatus(data);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setError("Stripe 订阅状态暂时无法核实，请刷新后再试，勿重复购买。");
    });
    return () => controller.abort();
  }, [studio]);
  if (!status?.status) return error ? <p role="alert">{error}</p> : null;

  async function manage() {
    setError("");
    setBusy(true);
    try {
      const response = await stripeRequest(studio, "portal");
      const payload = await response.json();
      if (!response.ok) throw Error(payload.error?.message ?? "暂时无法打开订阅管理。");
      const url = new URL(payload.value.url);
      if (url.protocol !== "https:" || url.hostname !== "billing.stripe.com") throw Error("Stripe 返回的地址无法核对。");
      window.location.href = url.href;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "暂时无法打开订阅管理。"); }
    finally { setBusy(false); }
  }

  return <section className="space-y-3 rounded-lg border border-border p-4 text-sm">
    <h2 className="font-semibold">Stripe 订阅与购买记录</h2>
    <p>{states[status.status] ?? "待核对"} · {status.renews ? "自动续费" : "当前不会自动续费"}</p>
    {status.endsAt && <p>已核对权益到期 {new Date(status.endsAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}</p>}
    {status.portalAvailable && <Button variant="outline" disabled={busy} onClick={() => void manage()}>管理或取消自动续费</Button>}
    {error && <p role="alert">{error}</p>}
    {status.history.length > 0 && <ul className="divide-y divide-border">{status.history.map((item, index) =>
      <li key={item.invoice_id + index} className="flex flex-wrap justify-between gap-2 break-all py-2">
        <span>{item.invoice_id}</span>
        <span>{item.amount_paid !== null && item.currency === "cny" ? `¥${(item.amount_paid / 100).toFixed(2)} · ` : ""}
          {states[item.outcome] ?? "待核对"}</span>
      </li>)}</ul>}
  </section>;
}

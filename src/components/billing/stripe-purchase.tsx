"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function StripePurchase({ studio, plan, period, live }: {
  studio: string;
  plan: string;
  period: "monthly" | "yearly";
  live: boolean;
}) {
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function open(action: "checkout" | "portal") {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/studio/membership/stripe", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-expected-studio-id": studio },
        body: JSON.stringify({ action, plan, period, consent }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setMessage(payload.error?.message ?? "暂时无法连接 Stripe。");
        return;
      }
      const target = new URL(payload.value.url);
      if (target.protocol !== "https:" || !["checkout.stripe.com","billing.stripe.com"].includes(target.hostname)) {
        setMessage("Stripe 返回的地址无法核对。");
        return;
      }
      window.location.href = target.href;
    } catch { setMessage("暂时无法连接 Stripe。"); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-xl border border-border p-5">
    <h2 className="font-semibold">Stripe 银行卡订阅 {!live && "· 测试模式"}</h2>
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
      我确认按所选周期自动续费。可在 Stripe 管理订阅和取消下次续费。
    </label>
    <div className="flex flex-wrap gap-2">
      <Button disabled={!consent || busy} onClick={() => void open("checkout")}>前往 Stripe 核对并结账</Button>
      <Button disabled={busy} variant="outline" onClick={() => void open("portal")}>管理 Stripe 订阅</Button>
    </div>
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}

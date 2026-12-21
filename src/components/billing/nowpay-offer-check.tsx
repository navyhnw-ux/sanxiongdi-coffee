"use client";

import { useState } from "react";
import { buttonVariants } from "@/components/ui/button";

export function NowpayOfferCheck({ plan, period, studio }: { plan: string; period: string; studio: string }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  async function check() {
    setBusy(true);
    setStatus("");
    try {
      const result = await fetch("/api/studio/membership/nowpay", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-expected-studio-id": studio },
        body: JSON.stringify({ plan, period }),
      });
      const payload = await result.json();
      if (!result.ok) {
        setStatus(payload.error?.code === "NOWPAY_DISABLED" ? "支付宝核验尚未开放。" : "暂时无法核对，请稍后重试。");
        return;
      }
      const data = payload.value;
      if (!data.offerVerified) setStatus("支付宝尚未确认此档位与价格。");
      else if (data.sync === "review") setStatus("权益与工作室记录不一致，已提交平台核对。");
      else if (data.sync === "activated" || data.sync === "renewed") setStatus("已按支付宝核验的有效期更新当前工作室权益，请刷新会员页。");
      else if (data.entitlement?.kind === "active") setStatus("支付宝已确认当前账号存在有效时长权益。");
      else if (data.entitlement?.kind === "purchase_required") setStatus("支付宝已核对档位，当前账号没有可用时长权益。付款入口待开放。");
      else setStatus("支付宝已核对档位。当前会员权益以工作室会员页为准。");
    } catch {
      setStatus("暂时无法核对，请稍后重试。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <button type="button" disabled={busy} onClick={check} className={buttonVariants({ variant: "outline" })}>
        {busy ? "正在核对" : "核对支付宝档位"}
      </button>
      {status && <p className="text-sm text-text-secondary" role="status">{status}</p>}
    </div>
  );
}

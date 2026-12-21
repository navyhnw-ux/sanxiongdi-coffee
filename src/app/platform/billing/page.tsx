"use client";

import Link from "next/link";
import { CommercialRecords } from "@/components/billing/commercial-records";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { requestPrivateApi } from "@/lib/private-api-client";

type Invoice = { id: string; amountFen: number; refundedFen: number };
type StripeEvent = { id: string; studio_id: string; invoice_id: string | null; event_type: string;
  amount_paid: number | null; currency: string | null; outcome: string; recorded_at: string };
type Billing = { sandboxEnabled: boolean; hasMore: boolean; invoices: Invoice[]; stripeEvents: StripeEvent[] | null };
const stripeOutcome: Record<string, string> = { paid: "已核对", failed: "支付失败", reversed: "退款或争议",
  review: "待核对", stale: "旧状态", ended: "订阅已结束" };
const currency = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY" });
const money = (fen: number) => currency.format(fen / 100);

export default function PlatformBillingPage() {
  const [ledger, setLedger] = useState<Billing | null>(null);
  const [error, setError] = useState("");
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void requestPrivateApi<Billing>(`/api/platform/billing?offset=${offset}`, undefined, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setLedger(value); })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "沙箱账本暂不可用。");
      });
    return () => controller.abort();
  }, [offset, retry]);

  function navigate(target: number) {
    setLedger(null);
    setError("");
    setOffset(target);
    setRetry((value) => value + 1);
  }

  return (
    <main className="mx-auto grid max-w-5xl gap-4 p-4 md:p-8">
      <Link className="w-fit underline" href="/platform">返回平台管理</Link>
      <h1 className="text-2xl font-semibold">账单与支付状态</h1>
      {error && <p role="alert">{error}</p>}
      {!ledger && !error && <p role="status">正在读取账单…</p>}
      {ledger && <>
        <CommercialRecords />
        <section className="grid gap-2 rounded-lg border border-border p-4 text-sm">
          <h2 className="text-base font-semibold">Stripe 对账记录</h2>
          <p>最近 50 条相关事件，异常优先。实际结算及退款金额须按发票号与 Stripe 核对。</p>
          {ledger.stripeEvents === null ? <p role="status">Stripe 对账记录暂不可用。</p> :
            ledger.stripeEvents.length === 0 ? <p>暂无 Stripe 记录。</p> :
              <ul className="divide-y divide-border">
                {ledger.stripeEvents.map(event => <li key={event.id} className="grid gap-1 break-all py-2">
                  <span>{stripeOutcome[event.outcome] ?? "处理中"} · {event.event_type}
                    {event.amount_paid !== null && event.currency === "cny" ? " · " + money(event.amount_paid) : ""}</span>
                  <small>工作室 {event.studio_id} · 发票 {event.invoice_id ?? "未关联"} · 事件 {event.id}</small>
                </li>)}
              </ul>}
        </section>
        <p>{ledger.sandboxEnabled ? "沙箱已启用。以下记录来自测试回调，在线支付未启用。" : "在线支付未启用。"}</p>
        {ledger.sandboxEnabled && ledger.invoices.length === 0 && <p>暂无测试账单。</p>}
        {ledger.invoices.length > 0 && <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead><tr className="border-b"><th className="p-2">测试账单</th><th className="p-2">账单金额</th><th className="p-2">已登记退款</th><th className="p-2">沙箱状态</th></tr></thead>
            <tbody>{ledger.invoices.map((row) => <tr key={row.id} className="border-b">
              <td className="break-all p-2">{row.id}</td>
              <td className="p-2">{money(row.amountFen)}</td>
              <td className="p-2">{money(row.refundedFen)}</td>
              <td className="p-2">{row.refundedFen === 0 ? "已登记" : row.refundedFen === row.amountFen ? "测试全额退款" : "测试部分退款"}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </>}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => navigate(offset)}>刷新</Button>
        {offset > 0 && <Button variant="outline" onClick={() => navigate(offset - 50)}>上一页</Button>}
        {ledger?.hasMore && <Button variant="outline" onClick={() => navigate(offset + 50)}>下一页</Button>}
      </div>
    </main>
  );
}

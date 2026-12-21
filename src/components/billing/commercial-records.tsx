"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { COMMERCIAL_PLANS, type CommercialPlanCode } from "@/domain/billing/commercial-plans";
import { requestPrivateApi } from "@/lib/private-api-client";

const states = { pending: "购买前核验", activated: "已开通", renewed: "已续期", review: "待核对" };
type Records = {
  feedbackOpen: boolean;
  feedback: { id: string; message: string; studio_id: string; created_at: string }[] | null;
  checks: { id: string; studio_id: string; state: keyof typeof states; plan: CommercialPlanCode;
    recorded_at: string; ends_at: string | null }[];
};
const time = (v: string) => new Date(v).toLocaleString("zh-CN", {timeZone:"Asia/Shanghai",hour12:false});

export function CommercialRecords({ studio, owner }: { studio?: string; owner?: boolean }) {
  const [data, setData] = useState<Records>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);
  const attempt = useRef("");
  useEffect(() => {
    const controller = new AbortController();
    void requestPrivateApi<Records>("/api/commercial", studio ? {action:"workspace",studio} : {action:"overview"},controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(() => { if (!controller.signal.aborted) setError("暂时无法加载记录。"); });
    return () => controller.abort();
  }, [studio, refresh]);
  async function change(action: string, id?: string) {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      if (action === "feedback") {
        attempt.current ||= crypto.randomUUID();
        await requestPrivateApi("/api/commercial", {action,studio,id:attempt.current,message});
        setNotice("已提交给平台管理员。");
        setMessage(""); attempt.current = "";
      } else {
        setData(await requestPrivateApi<Records>("/api/commercial", {action,id}));
        setNotice("已更新并记入审计。");
      }
    } catch (e) { setError(e instanceof Error ? e.message : "请重试。"); }
    finally { setBusy(false); }
  }
  return <section className="grid gap-3 rounded-lg border border-border bg-bg-elevated p-4 text-sm">
    {error && <p role="alert">{error} <button className="underline" onClick={() => { setError(""); setRefresh(r => r+1); }}>重新读取</button></p>}
    {notice && <p role="status">{notice}</p>}
    {!error && !data && <p role="status">正在读取记录…</p>}
    {data && <>
      {(!studio || owner) && <>
        <h2 className="text-base font-semibold">会员开通与续费记录</h2>
        <p className="text-text-secondary">最近 50 条权益核验，时间按北京时间显示。支付宝资金流水需另行核对。</p>
        {!data.checks.length && <p>暂无核验记录。</p>}
        {data.checks.map(c => <div key={c.id} className="flex flex-wrap justify-between gap-2 border-t border-border pt-2">
          <span>{time(c.recorded_at)} · {COMMERCIAL_PLANS[c.plan].label}</span>
          <strong>{states[c.state]}</strong>
          {c.ends_at && <span>核验到期日 {time(c.ends_at)}</span>}
          {!studio && <small className="w-full break-all">工作室 {c.studio_id} · 核验编号 {c.id}</small>}
        </div>)}
      </>}
      <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
        <h2 className="text-base font-semibold">用户反馈</h2>
        {!studio && <Button variant="outline" disabled={busy}
          onClick={() => void change(data.feedbackOpen ? "close_feedback" : "open_feedback")}>
          {data.feedbackOpen ? "关闭反馈入口" : "开放反馈入口"}
        </Button>}
      </div>
      {studio ? data.feedbackOpen ? <>
        <textarea className="rounded border border-border p-3" rows={3} maxLength={1000} disabled={busy}
          placeholder="请描述遇到的问题，勿填写密码、密钥或顾客个人信息。" aria-label="反馈内容" value={message}
          onChange={e => { setMessage(e.target.value); attempt.current = ""; setNotice(""); }} />
        <Button className="justify-self-start" disabled={busy || !message.trim()} onClick={() => void change("feedback")}>提交反馈</Button>
      </> : <p>反馈入口已关闭。</p> : <>
        {!data.feedback?.length && <p>暂无待处理反馈。</p>}
        {data.feedback?.map(f => <div key={f.id} className="space-y-2 border-t border-border pt-2">
          <small>{time(f.created_at)} · 工作室 {f.studio_id}</small>
          <p className="whitespace-pre-wrap break-all">{f.message}</p>
          <Button variant="outline" disabled={busy} onClick={() => void change("resolve",f.id)}>标记已处理</Button>
        </div>)}
      </>}
    </>}
  </section>;
}

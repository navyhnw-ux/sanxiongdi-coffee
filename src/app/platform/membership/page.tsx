"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import type { StudioPlan } from "@/lib/studio-membership";

type Plan = {
  code: StudioPlan; core_write: boolean; counter: boolean; storefront: boolean;
  member_limit: number; price_minor: number | null;
};
type Config = { trialDays: number; inviteHours: number; plans: Plan[] };
type Grant = {
  source: "internal" | "subscription";
  plan: StudioPlan;
  ends_at: string | null;
  revoked_at: string | null;
};
type StudioState = { name: string; grants: Grant[]; trial: { ends_at: string } | null };
const PLAN_LABEL: Record<StudioPlan, string> = { free: "免费版", lite: "Lite 个人版", professional: "专业版", business: "商业版" };
const SOURCE_LABEL = { internal: "内部授权", subscription: "订阅授权" };
const FIELDS = { core_write: "业务写入", counter: "iPad 柜台", storefront: "小程序销售" } as const;

async function request<T>(options: { studioId?: string; body?: Record<string, unknown> } = {}): Promise<T> {
  const { studioId, body } = options;
  const path = studioId ? `/api/platform/membership?studioId=${encodeURIComponent(studioId)}` : "/api/platform/membership";
  const response = await fetch(path, body ? {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  } : { cache: "no-store" });
  const result = await response.json() as { ok: true; value: T } | { ok: false; error: { message: string } };
  if (!result.ok) throw new Error(result.error.message);
  if (!response.ok) throw new Error("会员管理服务不可用。");
  return result.value;
}

function displayDate(value: string | null) {
  return value ? new Date(value).toLocaleString() : "长期有效";
}

function Management({ queryStudio }: { queryStudio: string }) {
  const [config, setConfig] = useState<Config | null>(null);
  const [studioState, setStudioState] = useState<StudioState | null>(null);
  const [studioId, setStudioId] = useState(queryStudio);
  const [loadedStudio, setLoadedStudio] = useState(queryStudio);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let valid = true;
    void request<Config>()
      .then((value) => { if (valid) setConfig(value); })
      .catch((cause: Error) => { if (valid) { setConfig(null); setError(cause.message); } });
    return () => { valid = false; };
  }, [reload]);

  useEffect(() => {
    if (!loadedStudio) return;
    let valid = true;
    void request<StudioState>({ studioId: loadedStudio })
      .then((value) => { if (valid) setStudioState(value); })
      .catch((cause: Error) => { if (valid) { setStudioState(null); setError(cause.message); } });
    return () => { valid = false; };
  }, [loadedStudio, reload]);

  async function save(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request({ body });
      setReload((n) => n + 1);
      setMessage("已保存并记录审计。");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败。");
    } finally {
      setBusy(false);
    }
  }

  function loadStudio(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setStudioState(null);
    setLoadedStudio(studioId.trim());
    setReload((n) => n + 1);
  }

  return (
    <main className="mx-auto grid max-w-5xl gap-5 p-4 md:p-8">
      <Link className="underline" href="/platform">返回平台管理</Link>
      <h1 className="text-2xl font-semibold">工作室套餐与授权</h1>
      {error && <p role="alert">{error} <button className="underline" onClick={() => {
        setError("");
        setReload((n) => n + 1);
      }}>重试</button></p>}
      {message && <p role="status">{message}</p>}
      {config && <>
        <section className="grid gap-4 rounded-lg border bg-bg-elevated p-4">
          <h2 className="text-lg font-semibold">套餐配置</h2>
          <form className="flex flex-wrap items-end gap-3" key={config.trialDays} onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            void save({ action: "setTrialDays", trialDays: Number(fields.get("trialDays")) });
          }}>
            <label className="grid gap-1">新试用时长（天，0 为暂停开放）
              <input name="trialDays" className="w-32 rounded border bg-bg-elevated p-2" type="number" required min={0} max={90} defaultValue={config.trialDays} />
            </label>
            <Button type="submit" disabled={busy}>保存试用时长</Button>
          </form>
          <form className="flex flex-wrap items-end gap-3" key={`invite-${config.inviteHours}`} onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            void save({ action: "setInviteHours", inviteHours: Number(fields.get("inviteHours")) });
          }}>
            <label className="grid gap-1">新邀请有效期（小时）
              <input name="inviteHours" className="w-32 rounded border bg-bg-elevated p-2" type="number" required min={1} max={168} defaultValue={config.inviteHours} />
            </label>
            <Button type="submit" disabled={busy}>保存邀请有效期</Button>
          </form>
          {config.plans.map((p) => (
            <form className="flex flex-wrap items-center gap-4 border-t pt-4" key={JSON.stringify(p)} onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              const price = String(fields.get("price") ?? "").trim();
              void save({ action: "setPlan", plan: p.code, coreWrite: fields.has("core_write"),
                counter: fields.has("counter"), storefront: fields.has("storefront"),
                memberLimit: Number(fields.get("memberLimit")), priceMinor: price ? Math.round(Number(price) * 100) : null });
            }}>
              <h3 className="font-medium">{PLAN_LABEL[p.code]}</h3>
              {(Object.keys(FIELDS) as Array<keyof typeof FIELDS>).map((key) => (
                <label key={key} className="flex items-center gap-2">
                  <input type="checkbox" name={key} defaultChecked={p[key]} />{FIELDS[key]}
                </label>
              ))}
              <label className="grid gap-1">成员额度
                <input name="memberLimit" className="w-28 rounded border bg-bg-elevated p-2" type="number" min={1} max={10000}
                  required defaultValue={p.member_limit} />
              </label>
              <label className="grid gap-1">参考价（人民币元）
                <input name="price" className="w-32 rounded border bg-bg-elevated p-2" type="number" min={0} max={1000000}
                  step={0.01} placeholder="未定价" defaultValue={p.price_minor == null ? "" : p.price_minor / 100} />
              </label>
              <Button type="submit" variant="outline" disabled={busy} aria-label={`保存${PLAN_LABEL[p.code]}`}>保存</Button>
            </form>
          ))}
        </section>
        <section className="grid gap-4 rounded-lg border bg-bg-elevated p-4">
          <h2 className="text-lg font-semibold">工作室授权</h2>
          <form className="flex flex-wrap items-end gap-3" onSubmit={loadStudio}>
            <label className="grid min-w-0 max-w-full gap-1">工作室 ID
              <input className="w-80 min-w-0 max-w-full rounded border bg-bg-elevated p-2" required disabled={busy} value={studioId} onChange={(event) => setStudioId(event.target.value)} />
            </label>
            <Button type="submit" disabled={busy} variant="outline">查询工作室</Button>
          </form>
          {studioState && studioId.trim() === loadedStudio && <>
            <h3 className="font-medium">{studioState.name}</h3>
            <p>试用到期时间 {studioState.trial ? displayDate(studioState.trial.ends_at) : "暂无试用记录"}</p>
            {studioState.grants.length === 0 && <p>暂无授权记录。</p>}
            <ul className="grid gap-3">
              {studioState.grants.map((grant) => (
                <li className="flex flex-wrap items-center gap-3" key={grant.source}>
                  <span>{SOURCE_LABEL[grant.source]} · {PLAN_LABEL[grant.plan]} · {displayDate(grant.ends_at)}</span>
                  {grant.revoked_at ? <span>已撤销</span> : <Button type="button" variant="outline" disabled={busy} onClick={() => {
                    if (window.confirm(`确认撤销 ${studioState.name}（${loadedStudio}）的${SOURCE_LABEL[grant.source]}？`)) {
                      void save({ action: "revoke", source: grant.source, studioId: loadedStudio });
                    }
                  }}>撤销{SOURCE_LABEL[grant.source]}</Button>}
                </li>
              ))}
            </ul>
            <form className="flex flex-wrap items-end gap-3 border-t pt-4" onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              const timestamp = String(fields.get("endsAt") ?? "");
              if (fields.get("source") === "subscription" && !timestamp) {
                setError("订阅授权需要到期时间。");
                return;
              }
              if (window.confirm(`确认保存 ${studioState.name}（${loadedStudio}）的授权？`)) {
                void save({ action: "grant", studioId: loadedStudio, source: fields.get("source"),
                  plan: fields.get("plan"), endsAt: timestamp ? new Date(timestamp).toISOString() : null });
              }
            }}>
              <label className="grid gap-1">授权类型
                <select name="source" className="rounded border bg-bg-elevated p-2">
                  <option value="internal">内部授权</option><option value="subscription">订阅授权</option>
                </select>
              </label>
              <label className="grid gap-1">套餐
                <select name="plan" className="rounded border bg-bg-elevated p-2">
                  <option value="lite">Lite 个人版</option><option value="professional">专业版</option><option value="business">商业版</option>
                </select>
              </label>
              <label className="grid gap-1">到期时间
                <input name="endsAt" className="rounded border bg-bg-elevated p-2" type="datetime-local" />
              </label>
              <Button type="submit" disabled={busy}>保存授权</Button>
            </form>
            <p className="text-sm text-text-secondary">平台授权独立于支付。当前未启用真实收费。</p>
          </>}
        </section>
      </>}
    </main>
  );
}

function SelectedStudio() {
  const queryStudio = useSearchParams().get("studioId") ?? "";
  return <Management key={queryStudio} queryStudio={queryStudio} />;
}

export default function PlatformMembershipPage() {
  return <Suspense fallback={<p role="status">正在读取会员管理…</p>}><SelectedStudio /></Suspense>;
}

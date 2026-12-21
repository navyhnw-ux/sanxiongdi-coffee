"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { CommercialRecords } from "@/components/billing/commercial-records";
import { StripeSubscription } from "@/components/billing/stripe-subscription";
import { useStudioMembership } from "@/components/layout/studio-membership-context";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { Toolbar } from "@/components/ui/toolbar";
import {
  requestStudioMembership,
  STUDIO_MEMBERSHIP_PATH,
  type StudioMembership,
} from "@/lib/studio-membership-client";
import { COMMERCIAL_PLANS } from "@/domain/billing/commercial-plans";
import { ROLE_LABEL } from "@/lib/studio-roles";

const PLAN_LABEL: Record<StudioMembership["plan"], string> = {
  free: "Free 探索版",
  lite: "Lite 个人版",
  professional: "Pro 专业版",
  business: "Business 商业版",
};

const STATUS_LABEL: Record<StudioMembership["status"], string> = {
  free: "免费",
  trial: "试用中",
  active: "生效中",
  internal: "内部授权",
  expired: "已到期",
};

const FEATURES = {
  coreWrite: "生产与经营录入",
  counter: "iPad 门店结算",
  storefront: "微信小程序销售",
  historyRead: "查看历史台账",
  basicExport: "基础导出",
} satisfies Record<keyof StudioMembership["capabilities"], string>;

const DATE_FORMAT = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Shanghai",
});

export default function StudioMembershipPage() {
  const { state, refresh, update } = useStudioMembership();
  const openingTrial = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function startTrial(studioId: string) {
    if (openingTrial.current) return;
    openingTrial.current = true;
    setPending(true);
    setError("");
    setMessage("");
    try {
      const result = await requestStudioMembership({ trialStudioId: studioId });
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      if (result.value.studioId !== studioId) {
        setError("工作室已切换，请刷新后重试。");
        return;
      }
      update(result.value);
      setMessage("工作室试用已开通。");
    } catch {
      setError("暂时无法确认试用状态，请刷新权限后查看结果。");
    } finally {
      openingTrial.current = false;
      setPending(false);
    }
  }

  const membership = state.kind === "ready" ? state.membership : null;
  const usage = membership?.usage;
  const plan = membership && COMMERCIAL_PLANS[membership.plan];
  const expires = membership?.endsAt ? new Date(membership.endsAt) : null;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <Toolbar title="工作室会员" description={membership?.studioName ?? "套餐、试用与工作室权益"}>
        <Link className="text-sm underline" href="/pricing">套餐与定价</Link>
        <Link className="text-sm underline" href="/settings/studio">工作室设置</Link>
        {state.kind !== "local" && (
          <Link className="text-sm underline" href="/settings/studio/select">切换工作室</Link>
        )}
      </Toolbar>

      {state.kind === "local" && (
        <FormAlert tone="info" title="离线台账">
          登录云端并选择工作室后，即可查看该工作室的会员权限。
          {" "}
          <Link className="underline" href={`/login?next=${encodeURIComponent(STUDIO_MEMBERSHIP_PATH)}`}>前往登录</Link>
        </FormAlert>
      )}
      {state.kind === "loading" && <p role="status">正在读取工作室会员信息…</p>}
      {state.kind === "error" && (
        <FormAlert title="暂时无法读取工作室会员">
          <p>{state.message}</p>
          {state.code === "NO_ACTIVE_STUDIO" ? (
            <Link className="underline" href="/settings/studio/select">选择工作室</Link>
          ) : state.code === "UNAUTHENTICATED" ? (
            <Link className="underline" href={`/login?next=${encodeURIComponent(STUDIO_MEMBERSHIP_PATH)}`}>重新登录</Link>
          ) : (
            <Button variant="outline" onClick={refresh}>重试</Button>
          )}
        </FormAlert>
      )}

      {membership && (
        <>
          <section className="space-y-3 rounded-lg border border-border bg-bg-elevated p-5" aria-labelledby="membership-status">
            <h2 id="membership-status" className="text-lg font-semibold">{PLAN_LABEL[membership.plan]}</h2>
            <dl className="grid gap-y-2 text-sm sm:grid-cols-[7rem_1fr]">
              <dt className="text-text-secondary">会员状态</dt>
              <dd>{STATUS_LABEL[membership.status]}</dd>
              <dt className="text-text-secondary">工作室角色</dt>
              <dd>{ROLE_LABEL[membership.role]}</dd>
              {expires && Number.isFinite(expires.getTime()) && (
                <>
                  <dt className="text-text-secondary">到期时间</dt>
                  <dd><time dateTime={membership.endsAt ?? undefined}>{DATE_FORMAT.format(expires)}（北京时间）</time></dd>
                </>
              )}
            </dl>
            {error && <p role="alert" className="text-status-danger">{error}</p>}
            {message && <p role="status" className="text-status-ok">{message}</p>}
          </section>

          {usage && plan && <section aria-label="用量与限额" className="space-y-2">
            <h2 className="font-semibold">用量与限额</h2>
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border md:grid-cols-4">
              {([
                ["工作室成员", usage.members, usage.memberLimit],
                ["我拥有的工作室", usage.workspaces.owned, usage.workspaces.limit],
                ["生豆档案", usage.greenBeans, plan.greenBeanLimit],
                ["本月烘焙", usage.monthlyRoasts, plan.monthlyRoastLimit],
              ] as const).map(([name, used, limit]) =>
                <div key={name} className="bg-bg-elevated p-3">
                  <dt className="text-xs text-text-secondary">{name}</dt>
                  <dd className={`mt-1 text-lg font-semibold tabular-nums ${limit && used >= limit ? "text-status-danger" : ""}`}>
                    {used} <span className="text-sm font-normal text-text-secondary">/ {limit ?? "不限"}</span>
                  </dd>
                </div>)}
            </dl>
            <p className="text-xs text-text-secondary">烘焙按北京时间自然月统计，新建批次即计入。达到限额后暂停新增，仍可查看和导出历史记录。</p>
          </section>}

          <section className="space-y-3" aria-labelledby="membership-rights">
            <h2 id="membership-rights" className="font-semibold">当前权益</h2>
            <ul className="divide-y divide-border rounded-md border border-border text-sm">
              {(Object.keys(FEATURES) as Array<keyof typeof FEATURES>).map((feature) => (
                <li key={feature} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span>{FEATURES[feature]}</span>
                  <span className={membership.capabilities[feature] ? "text-status-ok" : "text-text-secondary"}>
                    {membership.capabilities[feature] ? "已开放" : "未开放"}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-sm text-text-secondary">员工操作仍按各自的工作室角色授权。</p>
          </section>

          <CommercialRecords key={membership.studioId} studio={membership.studioId} owner={membership.role === "owner"} />
          {membership.role === "owner" && <StripeSubscription key={membership.studioId} studio={membership.studioId} />}
          <section className="space-y-3 border-t border-border pt-4" aria-labelledby="membership-upgrade">
            <h2 id="membership-upgrade" className="font-semibold">试用与升级</h2>
            {membership.role === "owner" ? (
              membership.trialAvailable && (
                <Button disabled={pending} onClick={() => void startTrial(membership.studioId)}>
                  {pending ? "正在开通…" : `开始 ${membership.trialDays} 天工作室试用`}
                </Button>
              )
            ) : (
              <p className="text-sm text-text-secondary">试用和套餐变更由工作室老板办理。</p>
            )}
            <section className="rounded-lg border border-border bg-bg-elevated p-4 space-y-2"><h3 className="font-medium">四档会员套餐</h3><p className="text-sm text-text-secondary">Free / Lite / Pro / Business。可查看计划权益及选择套餐，在线支付尚在独立验收，当前工作室已生效的权限不会改变。</p><Link href="/pricing" className="inline-flex rounded-md border border-border px-3 py-2 text-sm font-medium text-primary hover:bg-muted">查看套餐与购买入口</Link></section>
            <Button variant="outline" disabled={pending} onClick={() => {
              setError("");
              setMessage("");
              refresh();
            }}>刷新权限</Button>
          </section>
        </>
      )}
    </div>
  );
}

import Link from "next/link";
import { StripePurchase } from "@/components/billing/stripe-purchase";
import { checkoutPrice, client, stripeConfig } from "@/services/billing/stripe-billing";
import { advertisedPriceMinor, COMMERCIAL_PLANS } from "@/domain/billing/commercial-plans";
import { checkoutSelection } from "@/domain/billing/checkout-selection";
import { buttonVariants } from "@/components/ui/button";
import { NowpayOfferCheck } from "@/components/billing/nowpay-offer-check";
import { nowpayQueryConfig } from "@/services/billing/nowpay-probe";
import { verifiedActiveStudio } from "@/lib/studio-auth-v3";

export const dynamic = "force-dynamic";
type Query = { plan?: string | string[]; period?: string | string[] };
export default async function PurchasePreparationPage({ searchParams }: { searchParams: Promise<Query> }) {
  const params = await searchParams;
  const selection = checkoutSelection(params.plan, params.period);
  if (!selection) return <section className="mx-auto max-w-lg space-y-4 p-6">
    <h1 className="text-xl font-semibold">请选择会员套餐</h1>
    <Link href="/pricing" className={buttonVariants()}>查看套餐</Link>
  </section>;
  const { plan, period } = selection;
  const auth = await verifiedActiveStudio();
  const owner = auth.ok && auth.active.role === "owner";
  const price = advertisedPriceMinor(plan, period);
  const stripe = owner ? stripeConfig() : null;
  const offer = stripe?.offers.find(item => item.plan === plan && item.period === period);
  const stripeVerified = stripe && offer
    ? await checkoutPrice(client(stripe), offer, stripe).catch(() => false)
    : false;
  return <section className="mx-auto max-w-2xl space-y-5 px-1 py-4">
    <Link href="/pricing" className="text-sm text-primary hover:underline">返回套餐</Link>
    <h1 className="text-2xl font-semibold">会员购买准备</h1>
    <div className="space-y-4 rounded-xl border border-border bg-bg-elevated p-5">
      <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">{COMMERCIAL_PLANS[plan].label}</h2>
      <p className="text-sm text-text-secondary">{period === "monthly" ? "按月计费" : "按年计费"}</p></div>
      <span className="font-num text-2xl font-semibold">¥{price / 100}</span></div>
      <dl className="grid grid-cols-[auto_1fr] gap-3 border-t border-border pt-4 text-sm">
        <dt className="text-text-secondary">当前工作室</dt><dd>{auth.ok ? auth.active.studioName ?? "工作室" : "未确认"}</dd>
        <dt className="text-text-secondary">计划成员</dt><dd>{COMMERCIAL_PLANS[plan].members} 人</dd>
        <dt className="text-text-secondary">计划工作室</dt><dd>{COMMERCIAL_PLANS[plan].workspaces} 个</dd>
        <dt className="text-text-secondary">银行卡订阅</dt><dd>{stripeVerified ? (stripe?.live ? "Stripe · 自动续费" : "Stripe · 仅测试") : "暂未开放"}</dd>
        <dt className="text-text-secondary">支付宝时长包</dt><dd>不自动续费 · 暂未开放购买</dd>
      </dl>
      <div role="status" className="rounded-lg border border-border bg-bg-subtle p-3 text-sm leading-relaxed">
        {owner ? (stripeVerified ? "银行卡订阅需确认自动续费，可在会员页取消。权益以服务端核对到账结果为准。" : "暂时无法付款。已有权益仍可在会员页查看。") :
          auth.ok ? "仅工作室所有者可办理套餐升级。当前不支持付款。" : "请先确认登录身份和所属工作室。当前不支持付款。"}
      </div>
      {plan === "business" && period === "yearly" && <p className="text-sm text-text-secondary">支付宝商业版年付档位尚待收款平台核验。</p>}
    </div>
    {owner && stripe && stripeVerified && <StripePurchase key={auth.active.studioId + ":" + plan + ":" + period}
      studio={auth.active.studioId} plan={plan} period={period} live={stripe.live} />}
    {owner && nowpayQueryConfig() && <NowpayOfferCheck key={auth.active.studioId + ":" + plan + ":" + period}
      plan={plan} period={period} studio={auth.active.studioId} />}
    <div className="flex flex-wrap gap-3">
      <Link href={auth.ok ? "/settings/studio/membership" : "/settings/studio/select"} className={buttonVariants()}>{auth.ok ? "查看当前会员权益" : "选择工作室"}</Link>
      <Link href="/pricing" className={buttonVariants({variant:"outline"})}>更换套餐</Link>
    </div>
  </section>;
}

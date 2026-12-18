"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Minus } from "lucide-react";
import { COMMERCIAL_FEATURES, COMMERCIAL_PLAN_CODES, COMMERCIAL_PLANS, COMMERCIAL_ADDONS,
  advertisedPriceMinor, commercialFeatureLevel, type CommercialFeature, type CommercialPeriod, type CommercialPlanCode } from "@/domain/billing/commercial-plans";
import { buttonVariants } from "@/components/ui/button";

const descriptions: Record<CommercialPlanCode, string> = {
  free: "咖啡爱好者 · 从第一锅开始",
  lite: "个人烘焙师 · 独立管理生产",
  professional: "独立烘焙店 · 生产与零售",
  business: "商业烘焙厂 · 多工作室协同",
};
const highlights: Record<CommercialPlanCode, string[]> = {
  free: ["10 款生豆档案", "每月 10 锅烘焙记录", "基础杯测、云同步及导出"],
  lite: ["不限生豆档案及烘焙记录", "生熟豆库存、拼配配方", "单锅成本与损耗核算"],
  professional: ["生产任务、订单与批发管理", "iPad 称重台及标签溯源", "团队权限、经营利润分析"],
  business: ["多仓库及多工作室协同", "微信小程序商城权益", "开放 API 及品牌展示"],
};
const labels: Record<CommercialFeature, string> = {
  greenBeans: "生豆档案", roastRecords: "烘焙记录", curveAnalysis: "曲线分析", cupping: "杯测记录",
  cloudSync: "云端同步", basicExport: "基础数据导出", inventory: "生熟豆库存", roastLoss: "烘焙损耗分析",
  blendRecipes: "拼配配方", batchCost: "单锅成本", productionTasks: "生产任务", orders: "订单管理",
  customersWholesale: "客户及批发", ipadCounter: "iPad 称重销售台", scaleIntegration: "电子秤接入",
  batchTrace: "二维码批次溯源", labelPrinting: "标签打印", profitAnalysis: "经营利润分析",
  teamPermissions: "团队权限", wechatStorefront: "微信小程序商城", multiWarehouse: "多仓库",
  multiStore: "多门店协同", openApi: "开放 API", brandDisplay: "专属品牌展示",
};
const addOnLabels: Record<keyof typeof COMMERCIAL_ADDONS, string> = {
  wechatStorefront: "Pro 小程序商城", separateBrandMenu: "独立品牌豆单", aiRoastAssistant: "AI 烘焙助手",
  additionalWorkspace: "增加工作室", historicalMigration: "历史数据迁移", remoteSetupTraining: "远程设备配置与培训",
  brandedMiniProgram: "品牌小程序定制",
};
function yuan(minor: number) { return (minor / 100).toLocaleString("zh-CN", { maximumFractionDigits: 2 }); }

export function CommercialPricing() {
  const [period, setPeriod] = useState<CommercialPeriod>("yearly");
  return (
    <div className="space-y-8">
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
        <div><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">选择适合你的烘焙工作室套餐</h1>
          <p className="mt-3 text-sm text-text-secondary">从生豆入库到熟豆交付。专业版年付折合每天约 ¥2.73。</p></div>
        <div role="group" aria-label="付费周期" className="inline-flex shrink-0 rounded-lg border border-border bg-bg-elevated p-1">
          {(["monthly","yearly"] as const).map(item => <button key={item} type="button" aria-pressed={period === item}
            onClick={() => setPeriod(item)} className={"rounded-md px-4 py-2 text-sm font-medium " + (period === item ? "bg-primary text-primary-foreground" : "text-text-secondary hover:bg-muted")}>{item === "yearly" ? "年付" : "月付"}</button>)}
        </div>
      </div>
      <div role="status" className="rounded-lg border border-border bg-bg-subtle px-4 py-3 text-sm text-text-secondary">
        V1 商业化规划 · 在线支付与对应权益正在验收，暂不产生收费。现有用户权限保持不变，实际可用功能以工作台为准。
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {COMMERCIAL_PLAN_CODES.map(plan => {
          const info = COMMERCIAL_PLANS[plan];
          const price = advertisedPriceMinor(plan, period);
          const featured = plan === "professional";
          return <article key={plan} className={"flex min-w-0 flex-col rounded-xl border bg-bg-elevated p-5 " + (featured ? "border-primary ring-1 ring-primary" : "border-border")}>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold">{info.label}</h2>
              {featured && <span className="rounded bg-primary px-2 py-1 text-xs text-primary-foreground">推荐</span>}
            </div>
            <p className="mt-2 min-h-10 text-sm text-text-secondary">{descriptions[plan]}</p>
            <div className="mt-2 flex items-baseline gap-1"><span className="font-num text-3xl font-semibold tracking-tight">{price === 0 ? "免费" : "¥"+yuan(price)}</span>
              {price > 0 && <span className="text-sm text-text-secondary">/{period === "yearly" ? "年" : "月"}</span>}</div>
            <p className="mt-1 min-h-6 text-xs text-text-secondary">{price === 0 ? "永久免费探索" : period === "yearly" ? "折合约 ¥"+yuan(Math.round(price / 12))+"/月" : "固定时长，不自动续费"}</p>
            <p className="mt-4 border-y border-border py-3 text-sm">{info.members} 名成员 · {info.workspaces} 个工作室</p>
            <ul className="my-4 flex-1 space-y-3 text-sm">{highlights[plan].map(item => <li key={item} className="flex gap-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-primary"/><span>{item}</span></li>)}</ul>
            {plan === "business" && period === "yearly" && <p className="mb-2 text-xs text-text-secondary">年包待收款平台上架核验</p>}
            <Link className={buttonVariants({variant: featured ? "default" : "outline", size: "lg", className: "w-full"})}
              href={plan === "free" ? "/login?mode=register" : "/settings/studio/membership/purchase?plan="+plan+"&period="+period}>
              {plan === "free" ? "免费注册" : "选择套餐"}
            </Link>
          </article>;
        })}
      </div>
      <section aria-labelledby="feature-comparison" className="space-y-3">
        <h2 id="feature-comparison" className="text-xl font-semibold">规划权益对比</h2>
        <div className="overflow-x-auto rounded-lg border border-border" tabIndex={0} role="region" aria-label="套餐功能对比表">
          <table className="w-full min-w-[620px] border-collapse text-sm">
            <thead className="bg-bg-subtle"><tr><th scope="col" className="p-3 text-left">功能</th>{COMMERCIAL_PLAN_CODES.map(plan => <th key={plan} scope="col" className="p-3 text-center">{COMMERCIAL_PLANS[plan].label}</th>)}</tr></thead>
            <tbody>{COMMERCIAL_FEATURES.map(feature => <tr key={feature} className="border-t border-border"><th scope="row" className="px-3 py-2.5 text-left font-normal">{labels[feature]}</th>
              {COMMERCIAL_PLAN_CODES.map(plan => {
                const level = commercialFeatureLevel(plan, feature);
                const text = feature === "greenBeans" ? (plan === "free" ? "10 款" : "不限") :
                  feature === "roastRecords" ? (plan === "free" ? "10 锅/月" : "不限") :
                  level === "basic" ? "基础" : level === "optional" ? "选购" : null;
                return <td className="px-3 py-2.5 text-center" key={plan}>{text ?? (level === "included" ?
                  <span className="inline-flex text-primary" aria-label="包含"><Check className="size-4" aria-hidden/></span> :
                  <span className="inline-flex text-text-tertiary" aria-label="不包含"><Minus className="size-4" aria-hidden/></span>)}</td>;
              })}</tr>)}</tbody>
          </table>
        </div>
      </section>
      <section className="space-y-3" aria-labelledby="addon-plans">
        <h2 id="addon-plans" className="text-xl font-semibold">增值服务规划</h2>
        <div className="grid gap-2 sm:grid-cols-2">{(Object.keys(COMMERCIAL_ADDONS) as (keyof typeof COMMERCIAL_ADDONS)[]).map(key => {
          const offer = COMMERCIAL_ADDONS[key];
          return <div key={key} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-bg-elevated p-3 text-sm">
            <span>{addOnLabels[key]}</span><span className="shrink-0 font-num">¥{yuan(offer.priceMinor)}{offer.startingAt ? " 起" : ""}/{offer.period === "yearly" ? "年" : offer.period === "monthly" ? "月" : "次"}</span>
          </div>;
        })}</div>
        <p className="text-xs leading-relaxed text-text-secondary">首期不额外抽取订单交易佣金。支付通道、第三方认证、硬件和定制费用另计；企业定制另行商务报价。增值服务尚未开售。</p>
      </section>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { CommercialPricing } from "@/components/billing/commercial-pricing";

export const metadata: Metadata = { title: "会员套餐 · 三兄弟咖啡 OS", description: "了解咖啡烘焙工作室的四档会员计划及功能权益。" };

export default function PricingPage() {
  return <main className="min-h-dvh bg-background">
    <header className="border-b border-border"><div className="mx-auto flex max-w-[1320px] items-center justify-between gap-4 px-5 py-4 sm:px-8">
      <Link href="/" className="text-lg font-semibold tracking-tight">三兄弟咖啡 OS</Link>
      <div className="flex items-center gap-4 text-sm"><Link href="/login" className="text-text-secondary hover:underline">登录</Link><Link href="/settings/studio/membership" className="font-medium text-primary hover:underline">会员中心</Link></div>
    </div></header>
    <div className="mx-auto max-w-[1320px] px-5 py-10 sm:px-8 sm:py-14"><CommercialPricing/></div>
  </main>;
}

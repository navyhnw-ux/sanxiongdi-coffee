import Link from "next/link";
import { verifiedActiveStudio } from "@/lib/studio-auth-v3";

type Amounts = { bags: number; amount: string; cost: string | null; margin: string | null };
type Report = Amounts & {
  studioId: string;
  incomplete: number;
  rows: (Amounts & { id: string; lot_code: string; channel: "wechat" | "studio" })[];
};

// PostgreSQL returns decimal strings to preserve exact integer minor units.
function money(value: string | null) {
  if (value === null) return "待核成本";
  const digits = value.replace(/^-/, "").padStart(3, "0");
  return (value.startsWith("-") ? "-" : "") + "¥" + digits.slice(0, -2) + "." + digits.slice(-2);
}

export default async function MarginPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const month = (await searchParams).month ?? new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit",
  }).format(new Date());
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) return <Link href="/commerce/margin">月份无效，返回本月</Link>;
  const context = await verifiedActiveStudio();
  if (!context.ok) return <Link href="/settings/studio/select">请登录并选择工作室</Link>;
  if (!["owner", "manager"].includes(context.active.role)) return <p role="alert">仅老板和管理可查看出库毛利。</p>;
  const { data, error } = await context.supabase.rpc("shipment_margin_v12", {
    p_studio_id: context.active.studioId, p_month: month + "-01",
  });
  if (error?.code === "42501") return <p role="alert">当前工作室权限不足，请核对岗位和 <Link className="underline" href="/settings/studio/membership">Pro 或 Business 权益</Link>。</p>;
  if (error || data?.studioId !== context.active.studioId) return <p role="alert">暂时无法读取出库毛利，请刷新重试。</p>;
  const report = data as Report;
  return <main className="mx-auto grid w-full max-w-6xl gap-5 text-sm">
    <Link href="/commerce" className="w-fit underline">返回经营</Link>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">出库毛利</h1>
      <form className="flex items-center gap-2">
        <input aria-label="出库月份" name="month" type="month" defaultValue={month} required
          min="2000-01" max="2099-12" className="rounded border border-border bg-bg-elevated px-3 py-2"/>
        <button className="rounded bg-primary px-4 py-2 text-primary-foreground">查询</button>
      </form>
    </div>
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {[["已出库", report.bags + " 袋"], ["商品金额", money(report.amount)], ["批次成本", money(report.cost)],
        ["出库毛利", money(report.margin)]].map(([name, value]) => <div key={name} className="rounded-lg border border-border bg-bg-elevated p-4">
        <dt className="text-text-secondary">{name}</dt><dd className="mt-2 break-all text-xl font-semibold tabular-nums">{value}</dd>
      </div>)}
    </dl>
    <p className="leading-6 text-text-secondary">按北京时间统计当月人民币出库，含待收款订单。毛利按商品行售价减成品批次成本计算，未扣退货、运费、税费及其他费用。实收请另行核对。</p>
    {report.incomplete > 0 && <p role="status">有 {report.incomplete} 项批次成本待核，暂不汇总成本和毛利。</p>}
    {report.rows.length === 0 ? <p role="status">本月暂无已出库商品。</p> :
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[650px] text-right tabular-nums">
          <caption className="p-3 text-left font-semibold">按成品批次与渠道汇总 · 最近 100 项</caption>
          <thead className="bg-bg-subtle"><tr>{["成品批次", "渠道", "袋数", "商品金额", "成本", "毛利"].map(title =>
            <th key={title} className="p-3 first:text-left">{title}</th>)}</tr></thead>
          <tbody>{report.rows.map(row => <tr key={row.id + row.channel} className="border-t border-border">
            <th scope="row" className="p-3 text-left font-medium">{row.lot_code}</th>
            <td className="p-3">{row.channel === "wechat" ? "小程序" : "工作室"}</td>
            <td className="p-3">{row.bags}</td>
            <td className="p-3">{money(row.amount)}</td>
            <td className="p-3">{money(row.cost)}</td>
            <td className="p-3 font-semibold">{money(row.margin)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
  </main>;
}

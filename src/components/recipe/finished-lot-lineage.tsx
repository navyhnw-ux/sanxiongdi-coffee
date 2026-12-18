import Link from "next/link";
import { notFound } from "next/navigation";
import { FinishedLotRelease } from "@/components/recipe/finished-lot-release";
import { BatchTracePublication } from "@/components/recipe/batch-trace-publication";
import { readMpCloudGatewayUrl } from "@/services/mp/consumer-backend";
import { Toolbar } from "@/components/ui/toolbar";
import { withStudioDb } from "@/db/runtime";
import { traceFinishedLotLineage } from "@/services/trace-service";

const fieldLabels: Record<string, string> = {
  product: "商品", sku: "规格", skuCode: "规格编码", netWeightGrams: "净重（克）",
  quality: "质量状态", bags: "在库袋数", pendingBags: "待检袋数", status: "状态", completedAt: "完成时间",
  goodBags: "合格袋数", score: "杯测分数", decision: "杯测结论", submittedAt: "提交时间",
  actualInputGrams: "实际投料（克）", dropOutputGrams: "实际出豆（克）",
  origin: "产地", process: "处理法", variety: "品种", receivedDate: "收货日期", context: "来源",
};

export async function FinishedLotLineage({ id, backHref }: { id: string; backHref: string }) {
  const nodes = await withStudioDb((db, ownerId) => traceFinishedLotLineage(db, id, ownerId));
  if (!nodes?.length) notFound();
  const [lot, ...sources] = nodes;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <Toolbar title={lot.label} description="查看这批成品关联的内部生产记录。">
        <Link className="inline-flex min-h-11 items-center px-3 underline" href={backHref}>返回包装</Link>
      </Toolbar>
      <FinishedLotRelease id={id} pendingBags={Number(lot.meta?.pendingBags ?? 0)} />
      {readMpCloudGatewayUrl() ? <BatchTracePublication lotId={id} /> : null}
      {!sources.length ? <p className="text-sm text-text-secondary">这批成品暂无关联生产记录。</p> : null}
      <ol className="divide-y divide-border rounded border border-border">
        {nodes.map(({ kind, id: nodeId, label, meta }) => (
          <li className="px-4 py-3" key={kind + ":" + nodeId}>
            <h2 className="font-medium">{label}</h2>
            <dl className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
              {Object.entries(meta ?? {}).map(([key, value]) => (
                <div key={key}>
                  <dt className="text-text-tertiary">{fieldLabels[key] ?? key}</dt>
                  <dd>{value === "" || value == null ? "—" : value}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ol>
    </div>
  );
}

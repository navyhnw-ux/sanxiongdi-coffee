import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DEMO_LABEL, demoGreenLots } from "@/data/demo";
import { calculateAvailableQty } from "@/domain/inventory";
import { formatWeightGrams } from "@/lib/format";
import { cn } from "@/lib/utils";

const qualityLabel = {
  pending: "待检",
  released: "可用",
  quarantined: "隔离",
} as const;

export default async function GreenLotDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const lot = demoGreenLots.find((item) => item.id === id);
  if (!lot) notFound();

  const available = calculateAvailableQty(
    lot.releasedGrams,
    lot.reservedGrams,
  );

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div className="animate-fade-up">
        <Link
          href="/inventory"
          className="text-sm text-muted-foreground hover:text-primary"
        >
          ‹ 生豆批次
        </Link>
        <div className="mt-2 flex items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl tracking-tight text-brand-ink">
              {lot.name}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              供应商批次：{lot.supplierLotCode}
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <Badge variant="secondary">{qualityLabel[lot.qualityStatus]}</Badge>
            <Badge
              variant="outline"
              className="border-warning/40 bg-warning/15 text-warning-foreground"
            >
              {DEMO_LABEL}
            </Badge>
          </div>
        </div>
      </div>

      <section className="animate-fade-up-delay-1 rounded-xl border border-border/80 bg-card/80 p-4">
        <h2 className="text-sm text-muted-foreground">可用库存</h2>
        <p className="mt-1 font-display text-4xl text-brand-ink">
          {available.ok ? formatWeightGrams(available.value) : "—"}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          在库 {formatWeightGrams(lot.onHandGrams)} · 预留{" "}
          {formatWeightGrams(lot.reservedGrams)}
        </p>
      </section>

      <section className="animate-fade-up-delay-2 rounded-xl border border-border/80 bg-card/80 p-4">
        <h2 className="text-base font-medium">基本信息</h2>
        <dl className="mt-3 grid gap-2 text-sm">
          <div className="flex justify-between gap-3 border-b border-border/60 py-2">
            <dt className="text-muted-foreground">处理法</dt>
            <dd>{lot.process}</dd>
          </div>
          <div className="flex justify-between gap-3 border-b border-border/60 py-2">
            <dt className="text-muted-foreground">品种</dt>
            <dd>{lot.variety}</dd>
          </div>
          <div className="flex justify-between gap-3 border-b border-border/60 py-2">
            <dt className="text-muted-foreground">海拔</dt>
            <dd>未知</dd>
          </div>
          <div className="flex justify-between gap-3 py-2">
            <dt className="text-muted-foreground">水分</dt>
            <dd>
              {lot.moisturePercent !== null
                ? `${lot.moisturePercent}%（实测）`
                : "未知"}
            </dd>
          </div>
        </dl>
      </section>

      <div className="flex flex-wrap gap-3">
        <Link
          href="/production/roasts/new"
          className={cn(buttonVariants({ size: "lg" }), "min-h-11")}
        >
          新建烘焙
        </Link>
        <Link
          href="/inventory"
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "min-h-11",
          )}
        >
          库存流水
        </Link>
      </div>
    </div>
  );
}

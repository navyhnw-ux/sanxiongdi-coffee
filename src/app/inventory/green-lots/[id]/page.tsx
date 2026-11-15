import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { MetricValue } from "@/components/ui/metric";
import { StatusBadge } from "@/components/ui/status-badge";
import { ReleaseLotForm } from "@/components/inventory/release-lot-form";
import { withStudioDb } from "@/db/runtime";
import { getGreenLotDetail, listLocations } from "@/services/catalog-service";
import { listMovements } from "@/services/inventory-service";
import { formatWeightGrams, formatTimeZh } from "@/lib/format";
import { availableFromBalances, primaryQualityLabel } from "@/lib/lot-view";
import { cn } from "@/lib/utils";

export default async function GreenLotDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return withStudioDb(async (db, ownerId) => {
    const { id } = await params;
    const detail = getGreenLotDetail(db, id, ownerId);
    if (!detail.ok) notFound();
    const lot = detail.value;
    const { agg, available } = availableFromBalances(lot.balances);
    const locations = listLocations(db, ownerId);
    const movements = listMovements(db, ownerId, 100).filter(
      (m) => m.greenBeanLotId === lot.id,
    );
    const quality = primaryQualityLabel(lot);

    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <div className="animate-fade-up space-y-2">
          <Link
            href="/inventory"
            className="text-sm text-muted-foreground hover:text-primary"
          >
            ‹ 生豆批次
          </Link>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <h1 className="font-display text-3xl tracking-tight text-brand-ink">
                {lot.profileName}
              </h1>
              <p className="text-sm text-muted-foreground">
                供应商批次：{lot.supplierLotCode} · {lot.supplierName}
              </p>
            </div>
            <StatusBadge label={quality} />
          </div>
        </div>

        <section className="animate-fade-up-delay-1 space-y-2 border-b border-border pb-5">
          <h2 className="text-sm text-muted-foreground">可用库存</h2>
          <MetricValue size="xl" className="text-brand-primary">
            {available.ok ? formatWeightGrams(available.value) : "—"}
          </MetricValue>
          <p className="text-sm text-muted-foreground">
            在库{" "}
            <MetricValue size="sm" className="text-muted-foreground">
              {formatWeightGrams(agg.onHandGrams)}
            </MetricValue>{" "}
            · 预留{" "}
            <MetricValue size="sm" className="text-muted-foreground">
              {formatWeightGrams(agg.reservedQty)}
            </MetricValue>{" "}
            · 待检{" "}
            <MetricValue size="sm" className="text-muted-foreground">
              {formatWeightGrams(agg.pendingQty)}
            </MetricValue>{" "}
            · 已放行{" "}
            <MetricValue size="sm" className="text-muted-foreground">
              {formatWeightGrams(agg.releasedQty)}
            </MetricValue>
          </p>
        </section>

        <section className="animate-fade-up-delay-2 border-b border-border pb-5">
          <h2 className="text-base font-medium">基本信息</h2>
          <dl className="mt-3 grid gap-0 text-sm">
            <InfoRow
              label="产地"
              value={`${lot.originCountry}${lot.region ? ` · ${lot.region}` : ""}`}
            />
            <InfoRow label="处理法" value={lot.processMethod ?? "未知"} />
            <InfoRow label="品种" value={lot.variety ?? "未知"} />
            <InfoRow
              label="水分"
              value={
                lot.moisturePercent !== null
                  ? `${lot.moisturePercent}%${lot.moistureMethod ? `（${lot.moistureMethod}）` : ""}`
                  : "未知"
              }
            />
          </dl>
        </section>

        {agg.pendingQty > 0 && lot.balances[0] ? (
          <ReleaseLotForm
            lotId={lot.id}
            locationId={lot.balances[0].locationId}
            pendingGrams={agg.pendingQty}
            locations={locations}
          />
        ) : null}

        <section className="border-b border-border pb-5">
          <h2 className="text-base font-medium">最近活动</h2>
          {movements.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">暂无库存流水</p>
          ) : (
            <ul className="mt-3 grid gap-0 text-sm">
              {movements.slice(0, 10).map((m) => (
                <li
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 py-2 last:border-0"
                >
                  <span>
                    {m.movementType} · {m.direction === "in" ? "+" : "−"}
                    <MetricValue size="sm">
                      {formatWeightGrams(m.quantityGrams)}
                    </MetricValue>{" "}
                    · {m.qualityStatus}
                  </span>
                  <time
                    className="text-xs text-muted-foreground"
                    dateTime={m.createdAt}
                  >
                    {formatTimeZh(m.createdAt)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="flex flex-wrap gap-3">
          <Link
            href="/production/roasts/new"
            className={cn(buttonVariants({ size: "lg" }), "min-h-11")}
          >
            新建烘焙
          </Link>
          <Link
            href="/inventory/movements"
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

  });
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-border/70 py-2 last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right text-foreground">{value}</dd>
    </div>
  );
}

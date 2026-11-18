import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricValue } from "@/components/ui/metric";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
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
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar
          title={lot.profileName}
          description={`供应商批次：${lot.supplierLotCode} · ${lot.supplierName}`}
        >
          <StatusBadge label={quality} />
          <Link
            href="/inventory"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "min-h-11",
            )}
          >
            生豆批次
          </Link>
          <Link
            href="/production/roasts/new"
            className={cn(
              buttonVariants({ size: "lg" }),
              "min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover",
            )}
          >
            新建烘焙
          </Link>
        </Toolbar>

        <section className="space-y-2 border-b border-border pb-5">
          <h2 className="text-sm text-text-secondary">可用库存</h2>
          <MetricValue size="xl" className="text-primary">
            {available.ok ? formatWeightGrams(available.value) : "—"}
          </MetricValue>
          <p className="text-sm text-text-secondary">
            在库{" "}
            <MetricValue size="sm" className="text-text-secondary">
              {formatWeightGrams(agg.onHandGrams)}
            </MetricValue>{" "}
            · 预留{" "}
            <MetricValue size="sm" className="text-text-secondary">
              {formatWeightGrams(agg.reservedQty)}
            </MetricValue>{" "}
            · 待检{" "}
            <MetricValue size="sm" className="text-text-secondary">
              {formatWeightGrams(agg.pendingQty)}
            </MetricValue>{" "}
            · 已放行{" "}
            <MetricValue size="sm" className="text-text-secondary">
              {formatWeightGrams(agg.releasedQty)}
            </MetricValue>
          </p>
        </section>

        <section className="border-b border-border pb-5">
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
            <EmptyState
              className="mt-3"
              title="暂无库存流水"
              description="入库或调整后会出现在这里。"
              action={
                <Link
                  href="/inventory/movements"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "lg" }),
                    "mt-2 min-h-11",
                  )}
                >
                  库存流水
                </Link>
              }
            />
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
                    className="text-xs tabular-nums text-text-tertiary"
                    dateTime={m.createdAt}
                  >
                    {formatTimeZh(m.createdAt)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  });
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-border/70 py-2 last:border-0">
      <dt className="text-text-secondary">{label}</dt>
      <dd className="text-right text-foreground">{value}</dd>
    </div>
  );
}

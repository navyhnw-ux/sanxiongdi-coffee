import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricValue } from "@/components/ui/metric";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import { PackagingRunForm } from "@/components/recipe/packaging-run-form";
import { QUALITY_STATUS_LABEL } from "@/components/cupping/cupping-labels";
import {
  PRODUCTION_RUN_STATUS_LABEL,
  productionRunStatusTone,
  type ProductionRunStatus,
} from "@/lib/recipe-labels";
import { ensureDemoRecipeCatalog } from "@/services/recipe-service";
import {
  listFinishedLots,
  listPackagingBoms,
  listPackagingMaterials,
  listProductionRuns,
} from "@/services/production-service";
import type { QualityStatus } from "@/domain/types";
import { cn } from "@/lib/utils";

export const runtime = "nodejs";

export default async function PackagingPage() {
  return withStudioDb(async (db, ownerId) => {
    ensureDemoRecipeCatalog(db, ownerId);

    const boms = listPackagingBoms(db, ownerId);
    const materials = listPackagingMaterials(db, ownerId);
    const finished = listFinishedLots(db, ownerId);
    const runs = listProductionRuns(db, ownerId, "packaging");
    const lots = (
      db
        .prepare(
          `SELECT id, lot_code, on_hand_grams FROM roasted_lots
           WHERE owner_id = ? AND on_hand_grams > 0
           ORDER BY created_at DESC`,
        )
        .all(ownerId) as Array<{
        id: string;
        lot_code: string;
        on_hand_grams: number;
      }>
    ).map((r) => ({
      id: r.id,
      lotCode: r.lot_code,
      onHandGrams: r.on_hand_grams,
    }));
    const anyDemo =
      materials.some((m) => m.isDemo) || finished.some((f) => f.isDemo);

    return (
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar
          title="包装"
          description="包装须扣减散豆与包材并生成成品库存；损耗单独登记原因。"
        >
          {anyDemo ? <DemoBadge /> : null}
          <Link
            href="/production/recipes"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11")}
          >
            配方
          </Link>
        </Toolbar>

        <section className="flex flex-col gap-3" aria-label="包装 BOM">
          <h2 className="text-sm font-semibold text-foreground">包装 BOM</h2>
          {boms.length === 0 ? (
            <EmptyState title="尚无 BOM" description="先在配方中创建包装版本。" />
          ) : (
            <ul className="divide-y divide-border border border-border text-sm">
              {boms.map((b) => (
                <li
                  key={b.id}
                  className="flex flex-col gap-1 px-3 py-3 sm:flex-row sm:justify-between"
                >
                  <span className="font-medium text-foreground">
                    {b.skuName}
                    <span className="text-text-tertiary"> · {b.skuCode}</span>
                  </span>
                  <span className="text-text-tertiary">
                    净含量{" "}
                    <MetricValue className="inline">{b.netWeightGrams} g</MetricValue>
                    {b.labelVersion ? ` · 标签 ${b.labelVersion}` : ""} · 版本{" "}
                    {b.recipeVersionLabel}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex flex-col gap-3" aria-label="包材库存">
          <h2 className="text-sm font-semibold text-foreground">包材库存</h2>
          <ul className="divide-y divide-border border border-border text-sm">
            {materials.map((m) => (
              <li
                key={m.id}
                className="flex items-center justify-between gap-3 px-3 py-3"
              >
                <span className="inline-flex flex-wrap items-center gap-2">
                  {m.name}
                  {m.isDemo ? <DemoBadge /> : null}
                </span>
                <MetricValue>
                  {m.onHandQty} {m.unit}
                </MetricValue>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col gap-3" aria-label="执行包装">
          <h2 className="text-sm font-semibold text-foreground">执行包装</h2>
          <PackagingRunForm boms={boms} lots={lots} />
        </section>

        <section className="flex flex-col gap-3" aria-label="成品 Lot">
          <h2 className="text-sm font-semibold text-foreground">成品 Lot</h2>
          {finished.length === 0 ? (
            <EmptyState title="尚无成品库存" description="完成包装后会生成成品 Lot。" />
          ) : (
            <ul className="divide-y divide-border border border-border">
              {finished.map((f) => (
                <li
                  key={f.id}
                  className="flex flex-col gap-1 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      className="inline-flex min-h-11 items-center font-medium tabular-nums underline"
                      href={`/production/packaging/${encodeURIComponent(f.id)}`}
                    >
                      {f.lotCode}
                    </Link>
                    <StatusBadge
                      label={
                        QUALITY_STATUS_LABEL[f.qualityStatus as QualityStatus] ??
                        f.qualityStatus
                      }
                    />
                    {f.isDemo ? <DemoBadge /> : null}
                  </div>
                  <p className="text-xs text-text-tertiary">
                    {f.skuName} ·{" "}
                    <MetricValue className="inline text-xs">
                      {f.onHandBags} 袋
                    </MetricValue>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex flex-col gap-3" aria-label="包装运行">
          <h2 className="text-sm font-semibold text-foreground">包装运行</h2>
          {runs.length === 0 ? (
            <EmptyState title="尚无包装运行" description="执行一笔包装后会出现在这里。" />
          ) : (
            <ul className="divide-y divide-border border border-border">
              {runs.map((run) => (
                <li
                  key={run.id}
                  className="flex flex-col gap-1 px-3 py-3 sm:flex-row sm:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-foreground">{run.title}</span>
                    <StatusBadge
                      label={
                        PRODUCTION_RUN_STATUS_LABEL[
                          run.status as ProductionRunStatus
                        ]
                      }
                      tone={productionRunStatusTone(
                        run.status as ProductionRunStatus,
                      )}
                    />
                  </div>
                  <p className="text-xs tabular-nums text-text-tertiary">
                    {run.code}
                    {run.actualGoodBags != null
                      ? ` · ${run.actualGoodBags} 袋`
                      : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  });
}

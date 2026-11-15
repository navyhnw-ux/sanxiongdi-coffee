import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { MetricValue } from "@/components/ui/metric";
import { PackagingRunForm } from "@/components/recipe/packaging-run-form";
import { DEMO_LABEL } from "@/data/demo";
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

    return (
      <div className="flex flex-col gap-8">
        <div className="text-sm">
          <Link
            href="/production/recipes"
            className="text-muted-foreground hover:text-foreground"
          >
            ← 配方
          </Link>
        </div>
        <header>
          <h1 className="font-display text-3xl tracking-tight text-brand-ink">
            包装
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            包装须扣减散豆与包材并生成成品库存；损耗单独登记原因。
          </p>
        </header>

        <section className="flex flex-col gap-3">
          <h2 className="font-display text-xl text-brand-ink">包装 BOM</h2>
          <ul className="divide-y divide-border border-y border-border text-sm">
            {boms.map((b) => (
              <li
                key={b.id}
                className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between"
              >
                <span className="font-medium">
                  {b.skuName}
                  <span className="text-muted-foreground"> · {b.skuCode}</span>
                </span>
                <span className="text-muted-foreground">
                  净含量{" "}
                  <MetricValue className="inline">
                    {b.netWeightGrams} g
                  </MetricValue>
                  {b.labelVersion ? ` · 标签 ${b.labelVersion}` : ""} · 版本{" "}
                  {b.recipeVersionLabel}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="font-display text-xl text-brand-ink">包材库存</h2>
          <ul className="divide-y divide-border border-y border-border text-sm">
            {materials.map((m) => (
              <li
                key={m.id}
                className="flex items-center justify-between gap-3 py-3"
              >
                <span>
                  {m.name}
                  {m.isDemo ? (
                    <Badge
                      variant="outline"
                      className="ml-2 border-warning/40 bg-warning/15 text-warning-foreground"
                    >
                      {DEMO_LABEL}
                    </Badge>
                  ) : null}
                </span>
                <MetricValue>
                  {m.onHandQty} {m.unit}
                </MetricValue>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="font-display text-xl text-brand-ink">执行包装</h2>
          <PackagingRunForm boms={boms} lots={lots} />
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="font-display text-xl text-brand-ink">成品 Lot</h2>
          {finished.length === 0 ? (
            <p className="text-sm text-muted-foreground">尚无成品库存。</p>
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {finished.map((f) => (
                <li
                  key={f.id}
                  className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{f.lotCode}</span>
                    <StatusBadge
                      label={
                        QUALITY_STATUS_LABEL[f.qualityStatus as QualityStatus] ??
                        f.qualityStatus
                      }
                    />
                    {f.isDemo ? (
                      <Badge
                        variant="outline"
                        className="border-warning/40 bg-warning/15 text-warning-foreground"
                      >
                        {DEMO_LABEL}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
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

        <section className="flex flex-col gap-3">
          <h2 className="font-display text-xl text-brand-ink">包装运行</h2>
          <ul className="divide-y divide-border border-y border-border">
            {runs.map((run) => (
              <li
                key={run.id}
                className="flex flex-col gap-1 py-3 sm:flex-row sm:justify-between"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{run.title}</span>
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
                <p className="text-xs text-muted-foreground">
                  {run.code}
                  {run.actualGoodBags != null
                    ? ` · ${run.actualGoodBags} 袋`
                    : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    );

  });
}

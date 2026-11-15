import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { MetricValue } from "@/components/ui/metric";
import { BlendRunForm } from "@/components/recipe/blend-run-form";
import { DEMO_LABEL } from "@/data/demo";
import {
  PRODUCTION_RUN_STATUS_LABEL,
  PRODUCTION_RUN_TYPE_LABEL,
  productionRunStatusTone,
  type ProductionRunStatus,
} from "@/lib/recipe-labels";
import { ensureDemoRecipeCatalog, listRecipes } from "@/services/recipe-service";
import { listProductionRuns } from "@/services/production-service";
import { getRecipeDetail } from "@/services/recipe-service";

export const runtime = "nodejs";

export default async function BlendsPage() {
  return withStudioDb(async (db, ownerId) => {
    
    ensureDemoRecipeCatalog(db, ownerId);

    const versions = listRecipes(db, ownerId)
      .filter((r) => r.recipe.productionMode === "post_roast_blend")
      .flatMap((r) => {
        const detail = getRecipeDetail(db, r.recipe.id, ownerId);
        if (!detail) return [];
        return detail.versions
          .filter((v) => v.status === "published")
          .map((v) => ({
            id: v.id,
            label: v.versionLabel,
            recipeName: detail.recipe.name,
            ingredientCount: v.ingredients.length,
          }));
      });

    const lots = (
      db
        .prepare(
          `SELECT id, lot_code, on_hand_grams FROM roasted_lots
           WHERE owner_id = 'local-studio' AND on_hand_grams > 0
           ORDER BY created_at DESC`,
        )
        .all() as Array<{ id: string; lot_code: string; on_hand_grams: number }>
    ).map((r) => ({
      id: r.id,
      lotCode: r.lot_code,
      onHandGrams: r.on_hand_grams,
    }));

    const runs = listProductionRuns(db).filter(
      (r) => r.runType === "blend_post" || r.runType === "blend_pre",
    );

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
            拼配生产
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            烘焙前拼配按生豆重量；烘焙后拼配按熟豆重量。二者成本函数分开。
          </p>
        </header>

        <section className="flex flex-col gap-3">
          <h2 className="font-display text-xl text-brand-ink">烘焙后拼配</h2>
          <BlendRunForm versions={versions} lots={lots} />
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="font-display text-xl text-brand-ink">最近运行</h2>
          {runs.length === 0 ? (
            <p className="text-sm text-muted-foreground">尚无拼配运行。</p>
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {runs.map((run) => (
                <li
                  key={run.id}
                  className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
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
                    <StatusBadge
                      label={PRODUCTION_RUN_TYPE_LABEL[run.runType] ?? run.runType}
                    />
                    {run.isDemo ? (
                      <Badge
                        variant="outline"
                        className="border-warning/40 bg-warning/15 text-warning-foreground"
                      >
                        {DEMO_LABEL}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {run.code}
                    {run.actualGoodOutputGrams != null
                      ? ` · 产出 `
                      : ""}
                    {run.actualGoodOutputGrams != null ? (
                      <MetricValue className="inline text-xs">
                        {(run.actualGoodOutputGrams / 1000).toFixed(2)} kg
                      </MetricValue>
                    ) : null}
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

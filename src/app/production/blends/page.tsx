import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricValue } from "@/components/ui/metric";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import { BlendRunForm } from "@/components/recipe/blend-run-form";
import {
  PRODUCTION_RUN_STATUS_LABEL,
  PRODUCTION_RUN_TYPE_LABEL,
  productionRunStatusTone,
  type ProductionRunStatus,
} from "@/lib/recipe-labels";
import { ensureDemoRecipeCatalog, listRecipes } from "@/services/recipe-service";
import { listProductionRuns } from "@/services/production-service";
import { getRecipeDetail } from "@/services/recipe-service";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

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
           WHERE owner_id = ? AND on_hand_grams > 0
           ORDER BY created_at DESC`,
        )
        .all(ownerId) as Array<{ id: string; lot_code: string; on_hand_grams: number }>
    ).map((r) => ({
      id: r.id,
      lotCode: r.lot_code,
      onHandGrams: r.on_hand_grams,
    }));

    const runs = listProductionRuns(db).filter(
      (r) => r.runType === "blend_post" || r.runType === "blend_pre",
    );
    const anyDemo = runs.some((r) => r.isDemo);

    return (
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar
          title="拼配"
          description="烘焙前拼配按生豆重量；烘焙后拼配按熟豆重量。二者成本函数分开。"
        >
          {anyDemo ? <DemoBadge /> : null}
          <Link
            href="/production/recipes"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11")}
          >
            配方
          </Link>
        </Toolbar>

        <section className="flex flex-col gap-3" aria-label="烘焙后拼配">
          <h2 className="text-sm font-semibold text-foreground">烘焙后拼配</h2>
          <BlendRunForm versions={versions} lots={lots} />
        </section>

        <section className="flex flex-col gap-3" aria-label="最近运行">
          <h2 className="text-sm font-semibold text-foreground">最近运行</h2>
          {runs.length === 0 ? (
            <EmptyState title="尚无拼配运行" description="完成一笔拼配后会出现在这里。" />
          ) : (
            <ul className="divide-y divide-border border border-border">
              {runs.map((run) => (
                <li
                  key={run.id}
                  className="flex flex-col gap-1 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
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
                    <StatusBadge
                      label={PRODUCTION_RUN_TYPE_LABEL[run.runType] ?? run.runType}
                    />
                    {run.isDemo ? <DemoBadge /> : null}
                  </div>
                  <p className="text-xs text-text-tertiary">
                    <span className="tabular-nums">{run.code}</span>
                    {run.actualGoodOutputGrams != null ? " · 产出 " : ""}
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

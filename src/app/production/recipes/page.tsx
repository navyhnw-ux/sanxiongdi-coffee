import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import {
  PRODUCTION_MODE_LABEL,
  RECIPE_VERSION_STATUS_LABEL,
  recipeVersionStatusTone,
} from "@/lib/recipe-labels";
import {
  ensureDemoRecipeCatalog,
  listRecipes,
} from "@/services/recipe-service";
import type { RecipeVersionStatus } from "@/domain/recipe";
import { cn } from "@/lib/utils";

export const runtime = "nodejs";

export default async function RecipesPage() {
  return withStudioDb(async (db, ownerId) => {
    ensureDemoRecipeCatalog(db, ownerId);
    const rows = listRecipes(db, ownerId);
    const anyDemo = rows.some(({ recipe }) => recipe.isDemo);

    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
        <Toolbar
          title="配方"
          description="已发布且被生产引用的版本不可改；修改须新建版本。只读成员不可见本组。"
        >
          {anyDemo ? <DemoBadge /> : null}
          <Link
            href="/production/blends"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11")}
          >
            拼配
          </Link>
          <Link
            href="/production/packaging"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11")}
          >
            包装
          </Link>
          <Link
            href="/production/recipes/new"
            className={cn(
              buttonVariants({ size: "lg" }),
              "min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover",
            )}
          >
            新建配方
          </Link>
        </Toolbar>

        {rows.length === 0 ? (
          <EmptyState title="尚无配方" description="创建产品与配方版本后即可用于生产。" />
        ) : (
          <ul className="divide-y divide-border border border-border">
            {rows.map(({ recipe, productName, latestVersionLabel, latestStatus }) => (
              <li key={recipe.id}>
                <Link
                  href={`/production/recipes/${recipe.id}`}
                  className="flex flex-col gap-2 px-3 py-4 transition hover:bg-bg-subtle sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">
                        {recipe.name}
                      </span>
                      {latestStatus ? (
                        <StatusBadge
                          label={
                            RECIPE_VERSION_STATUS_LABEL[
                              latestStatus as RecipeVersionStatus
                            ]
                          }
                          tone={recipeVersionStatusTone(
                            latestStatus as RecipeVersionStatus,
                          )}
                        />
                      ) : null}
                      {recipe.isDemo ? <DemoBadge /> : null}
                    </div>
                    <p className="text-xs text-text-tertiary">
                      <span className="tabular-nums">{recipe.code}</span>
                      {" · "}
                      {productName} · {PRODUCTION_MODE_LABEL[recipe.productionMode]}
                      {latestVersionLabel ? ` · ${latestVersionLabel}` : ""}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  });
}

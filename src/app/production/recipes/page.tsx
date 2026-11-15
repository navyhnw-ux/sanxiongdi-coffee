import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { DEMO_LABEL } from "@/data/demo";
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

export const runtime = "nodejs";

export default async function RecipesPage() {
  return withStudioDb(async (db, ownerId) => {
    ensureDemoRecipeCatalog(db, ownerId);
    const rows = listRecipes(db, ownerId);

    return (
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-3xl tracking-tight text-brand-ink">
              配方
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              已发布且被生产引用的版本不可改；修改须新建版本。演示配方已标注。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/production/blends"
              className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm"
            >
              拼配生产
            </Link>
            <Link
              href="/production/packaging"
              className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm"
            >
              包装
            </Link>
            <Link
              href="/production/recipes/new"
              className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm text-primary-foreground"
            >
              新建配方
            </Link>
          </div>
        </header>

        {rows.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
            尚无配方。
          </p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {rows.map(({ recipe, productName, latestVersionLabel, latestStatus }) => (
              <li key={recipe.id}>
                <Link
                  href={`/production/recipes/${recipe.id}`}
                  className="flex flex-col gap-2 py-4 transition hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{recipe.name}</span>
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
                      {recipe.isDemo ? (
                        <Badge
                          variant="outline"
                          className="border-warning/40 bg-warning/15 text-warning-foreground"
                        >
                          {DEMO_LABEL}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {recipe.code} · {productName} ·{" "}
                      {PRODUCTION_MODE_LABEL[recipe.productionMode]}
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

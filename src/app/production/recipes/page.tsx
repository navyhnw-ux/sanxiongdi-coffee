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
import { PAGE_SHELL } from "@/lib/ui-shell";
import { cn } from "@/lib/utils";

export const runtime = "nodejs";

export default async function RecipesPage() {
  return withStudioDb(async (db, ownerId) => {
    ensureDemoRecipeCatalog(db, ownerId);
    const rows = listRecipes(db, ownerId);
    const anyDemo = rows.some(({ recipe }) => recipe.isDemo);

    return (
      <div className={PAGE_SHELL}>
        <Toolbar
          title="配方"
          description="已发布且被生产引用的版本不可改；修改须新建版本"
        >
          {anyDemo ? <DemoBadge /> : null}
          <Link
            href="/production/blends"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "min-h-11",
            )}
          >
            拼配
          </Link>
          <Link
            href="/production/packaging"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "min-h-11",
            )}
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
          <EmptyState
            title="尚无配方"
            description="创建产品与配方版本后即可用于生产。"
            action={
              <Link
                href="/production/recipes/new"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "mt-2 min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover",
                )}
              >
                新建配方
              </Link>
            }
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto border border-border lg:block">
              <table className="w-full min-w-[36rem] border-collapse text-sm">
                <thead className="border-b border-border text-left text-xs text-text-tertiary">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">配方</th>
                    <th className="px-3 py-2.5 font-medium">产品 / 模式</th>
                    <th className="px-3 py-2.5 font-medium">版本</th>
                    <th className="px-3 py-2.5 font-medium">状态</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map(
                    ({
                      recipe,
                      productName,
                      latestVersionLabel,
                      latestStatus,
                    }) => (
                      <tr key={recipe.id} className="hover:bg-bg-subtle/50">
                        <td className="px-3 py-1.5">
                          <Link
                            href={`/production/recipes/${recipe.id}`}
                            className="inline-flex min-h-11 flex-col justify-center hover:underline"
                          >
                            <span className="break-words font-medium">
                              {recipe.name}
                            </span>
                            <span className="font-mono-id text-xs tabular-nums text-text-tertiary">
                              {recipe.code}
                              {recipe.isDemo ? " · 演示" : ""}
                            </span>
                          </Link>
                        </td>
                        <td className="px-3 py-2.5 text-text-secondary">
                          {productName} ·{" "}
                          {PRODUCTION_MODE_LABEL[recipe.productionMode]}
                        </td>
                        <td className="px-3 py-2.5 text-text-secondary">
                          {latestVersionLabel ?? "—"}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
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
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-border border border-border lg:hidden">
              {rows.map(
                ({
                  recipe,
                  productName,
                  latestVersionLabel,
                  latestStatus,
                }) => (
                  <li key={recipe.id}>
                    <Link
                      href={`/production/recipes/${recipe.id}`}
                      className="flex min-h-14 flex-col justify-center gap-1.5 px-3 py-3 hover:bg-bg-subtle"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="break-words font-medium">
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
                      <p className="break-words text-xs text-text-tertiary">
                        <span className="tabular-nums">{recipe.code}</span>
                        {" · "}
                        {productName} ·{" "}
                        {PRODUCTION_MODE_LABEL[recipe.productionMode]}
                        {latestVersionLabel ? ` · ${latestVersionLabel}` : ""}
                      </p>
                    </Link>
                  </li>
                ),
              )}
            </ul>
          </>
        )}
      </div>
    );
  });
}

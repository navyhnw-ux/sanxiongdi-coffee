import Link from "next/link";
import { notFound } from "next/navigation";
import { withStudioDb } from "@/db/runtime";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { MetricValue } from "@/components/ui/metric";
import { Toolbar } from "@/components/ui/toolbar";
import {
  PRODUCTION_MODE_LABEL,
  RECIPE_VERSION_STATUS_LABEL,
  recipeVersionStatusTone,
} from "@/lib/recipe-labels";
import { getRecipeDetail } from "@/services/recipe-service";
import { PackagingSpecForm } from "@/components/recipe/packaging-spec-form";
import { PublishVersionButton } from "@/components/recipe/publish-version-button";
import { cn } from "@/lib/utils";

export const runtime = "nodejs";

export default async function RecipeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return withStudioDb(async (db, ownerId) => {
    const { id } = await params;
    const detail = getRecipeDetail(db, id, ownerId);
    if (!detail) notFound();

    const description = [
      detail.recipe.code,
      `产品 ${detail.product.name}`,
      detail.product.flavorDirection,
    ]
      .filter(Boolean)
      .join(" · ");

    return (
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar title={detail.recipe.name} description={description}>
          <StatusBadge
            label={PRODUCTION_MODE_LABEL[detail.recipe.productionMode]}
          />
          {detail.recipe.isDemo ? <DemoBadge /> : null}
          <Link
            href="/production/recipes"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "min-h-11",
            )}
          >
            配方列表
          </Link>
        </Toolbar>

        <section className="flex flex-col gap-4">
          <h2 className="text-sm font-medium text-foreground">版本</h2>
          {detail.versions.length === 0 ? (
            <EmptyState title="尚无版本" description="新建配方时会创建草稿版本。" />
          ) : (
            detail.versions.map((v) => (
              <div
                key={v.id}
                className="flex flex-col gap-3 border-y border-border py-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium tabular-nums">
                    {v.versionLabel}
                  </span>
                  <StatusBadge
                    label={RECIPE_VERSION_STATUS_LABEL[v.status]}
                    tone={recipeVersionStatusTone(v.status)}
                  />
                  {v.status === "draft" ? (
                    <PublishVersionButton versionId={v.id} />
                  ) : null}
                </div>
                <p className="text-xs text-text-tertiary">
                  基准重量{" "}
                  <MetricValue className="inline">
                    {(v.baseWeightGrams / 1000).toFixed(2)} kg
                  </MetricValue>
                  · 比例容差 ±{(v.ratioToleranceBps / 100).toFixed(2)}%
                  {v.notes ? ` · ${v.notes}` : ""}
                </p>
                <ul className="flex flex-col gap-1 text-sm">
                  {v.ingredients.map((ing) => (
                    <li
                      key={ing.id}
                      className="flex items-center justify-between gap-3 border-b border-border/50 py-2 last:border-0"
                    >
                      <span>{ing.displayName}</span>
                      <MetricValue>
                        {(ing.targetRatioBps / 100).toFixed(2)}%
                      </MetricValue>
                    </li>
                  ))}
                </ul>
                {v.status === "published" && !detail.recipe.isDemo && !detail.product.isDemo ? (
                  <PackagingSpecForm recipeId={detail.recipe.id} versionId={v.id} />
                ) : null}
              </div>
            ))
          )}
        </section>

        {detail.packagingBom ? (
          <section className="flex flex-col gap-3 border-t border-border pt-4">
            <h2 className="text-sm font-medium text-foreground">包装 BOM</h2>
            <p className="text-sm text-text-secondary">
              净含量{" "}
              <MetricValue className="inline">
                {detail.packagingBom.netWeightGrams} g
              </MetricValue>
              {detail.packagingBom.labelVersion
                ? ` · 标签 ${detail.packagingBom.labelVersion}`
                : ""}
              · 允许损耗{" "}
              {(detail.packagingBom.allowedLossBps / 100).toFixed(2)}%
            </p>
            <ul className="text-sm">
              {detail.packagingBom.lines.map((l) => (
                <li
                  key={l.id}
                  className="flex justify-between border-b border-border/50 py-2"
                >
                  <span>
                    {l.materialName}
                    <span className="tabular-nums text-text-tertiary">
                      {" "}
                      ({l.materialCode})
                    </span>
                  </span>
                  <MetricValue>
                    {l.quantityPerBag} {l.unit}/袋
                  </MetricValue>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    );
  });
}

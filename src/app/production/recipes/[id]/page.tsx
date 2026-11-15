import Link from "next/link";
import { notFound } from "next/navigation";
import { withStudioDb } from "@/db/runtime";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { MetricValue } from "@/components/ui/metric";
import { DEMO_LABEL } from "@/data/demo";
import {
  PRODUCTION_MODE_LABEL,
  RECIPE_VERSION_STATUS_LABEL,
  recipeVersionStatusTone,
} from "@/lib/recipe-labels";
import { getRecipeDetail } from "@/services/recipe-service";
import { PublishVersionButton } from "@/components/recipe/publish-version-button";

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

    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Link
            href="/production/recipes"
            className="text-muted-foreground hover:text-foreground"
          >
            ← 配方列表
          </Link>
        </div>

        <header className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-3xl tracking-tight text-brand-ink">
              {detail.recipe.name}
            </h1>
            <StatusBadge
              label={PRODUCTION_MODE_LABEL[detail.recipe.productionMode]}
            />
            {detail.recipe.isDemo ? (
              <Badge
                variant="outline"
                className="border-warning/40 bg-warning/15 text-warning-foreground"
              >
                {DEMO_LABEL}
              </Badge>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground">
            {detail.recipe.code} · 产品 {detail.product.name}
            {detail.product.flavorDirection
              ? ` · ${detail.product.flavorDirection}`
              : ""}
          </p>
        </header>

        <section className="flex flex-col gap-4">
          <h2 className="font-display text-xl text-brand-ink">版本</h2>
          {detail.versions.map((v) => (
            <div
              key={v.id}
              className="flex flex-col gap-3 border-y border-border py-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{v.versionLabel}</span>
                <StatusBadge
                  label={RECIPE_VERSION_STATUS_LABEL[v.status]}
                  tone={recipeVersionStatusTone(v.status)}
                />
                {v.status === "draft" ? (
                  <PublishVersionButton versionId={v.id} />
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">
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
            </div>
          ))}
        </section>

        {detail.packagingBom ? (
          <section className="flex flex-col gap-3 border-t border-border pt-4">
            <h2 className="font-display text-xl text-brand-ink">包装 BOM</h2>
            <p className="text-sm text-muted-foreground">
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
                    <span className="text-muted-foreground">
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

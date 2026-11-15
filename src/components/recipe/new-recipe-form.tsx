"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import type { ProductionMode } from "@/domain/recipe";

type IngredientDraft = {
  displayName: string;
  targetRatioBps: string;
};

export function NewRecipeForm() {
  const router = useRouter();
  const [productName, setProductName] = useState("");
  const [productCode, setProductCode] = useState("");
  const [recipeName, setRecipeName] = useState("");
  const [recipeCode, setRecipeCode] = useState("");
  const [mode, setMode] = useState<ProductionMode>("post_roast_blend");
  const [baseKg, setBaseKg] = useState("1");
  const [lines, setLines] = useState<IngredientDraft[]>([
    { displayName: "组分 A", targetRatioBps: "6000" },
    { displayName: "组分 B", targetRatioBps: "4000" },
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const baseWeightGrams = Math.round(Number(baseKg) * 1000);
    try {
      const res = await fetch("/api/recipes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productCode,
          productName,
          recipeCode,
          recipeName,
          productionMode: mode,
          baseWeightGrams,
          ingredients: lines.map((l) => ({
            displayName: l.displayName,
            ingredientKind:
              mode === "pre_roast_blend" ? "green_lot" : "roasted_lot",
            targetRatioBps: Number(l.targetRatioBps),
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(
          explainDomainError(json.error?.code, json.error?.message) ||
            explainHttpFailure(res.status),
        );
        return;
      }
      router.push(`/production/recipes/${json.value.recipe.id}`);
      router.refresh();
    } catch {
      setError(explainHttpFailure(500));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="flex max-w-xl flex-col gap-4" onSubmit={onSubmit}>
      {error ? (
        <FormAlert tone="danger" title="创建失败">
          {error}
        </FormAlert>
      ) : null}
      <Field label="产品名称">
        <Input
          className="min-h-11"
          value={productName}
          onChange={(e) => setProductName(e.target.value)}
          required
        />
      </Field>
      <Field label="产品编码">
        <Input
          className="min-h-11"
          value={productCode}
          onChange={(e) => setProductCode(e.target.value)}
          required
        />
      </Field>
      <Field label="配方名称">
        <Input
          className="min-h-11"
          value={recipeName}
          onChange={(e) => setRecipeName(e.target.value)}
          required
        />
      </Field>
      <Field label="配方编码">
        <Input
          className="min-h-11"
          value={recipeCode}
          onChange={(e) => setRecipeCode(e.target.value)}
          required
        />
      </Field>
      <Field label="生产方式">
        <NativeSelect
          className="min-h-11"
          value={mode}
          onChange={(e) => setMode(e.target.value as ProductionMode)}
        >
          <option value="single_origin">单品</option>
          <option value="pre_roast_blend">烘焙前拼配</option>
          <option value="post_roast_blend">烘焙后拼配</option>
          <option value="packaging_bom">包装 BOM</option>
        </NativeSelect>
      </Field>
      <Field label="基准重量 (kg)">
        <Input
          className="min-h-11 tabular-nums"
          type="number"
          step="0.01"
          min="0.01"
          value={baseKg}
          onChange={(e) => setBaseKg(e.target.value)}
          required
        />
      </Field>
      <div className="flex flex-col gap-3">
        <p className="text-sm font-medium">原料比例（万分之一，合计 10000）</p>
        {lines.map((line, idx) => (
          <div key={idx} className="grid gap-2 sm:grid-cols-2">
            <Input
              className="min-h-11"
              placeholder="组分名称"
              value={line.displayName}
              onChange={(e) => {
                const next = [...lines];
                next[idx] = { ...line, displayName: e.target.value };
                setLines(next);
              }}
              required
            />
            <Input
              className="min-h-11 tabular-nums"
              placeholder="比例 bps"
              value={line.targetRatioBps}
              onChange={(e) => {
                const next = [...lines];
                next[idx] = { ...line, targetRatioBps: e.target.value };
                setLines(next);
              }}
              required
            />
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() =>
            setLines([...lines, { displayName: "", targetRatioBps: "0" }])
          }
        >
          添加原料行
        </Button>
      </div>
      <Button type="submit" className="min-h-11" disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : null}
        创建草稿版本
      </Button>
    </form>
  );
}

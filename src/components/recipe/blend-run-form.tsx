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
import { useStableIdempotencyKey } from "@/lib/idempotency-key";

type LotOpt = { id: string; lotCode: string; onHandGrams: number };
type VersionOpt = {
  id: string;
  label: string;
  recipeName: string;
  ingredientCount: number;
};

export function BlendRunForm({
  versions,
  lots,
}: {
  versions: VersionOpt[];
  lots: LotOpt[];
}) {
  const router = useRouter();
  const [versionId, setVersionId] = useState(versions[0]?.id ?? "");
  const [title, setTitle] = useState("烘焙后拼配");
  const [targetKg, setTargetKg] = useState("1");
  const [lotA, setLotA] = useState(lots[0]?.id ?? "");
  const [lotB, setLotB] = useState(lots[1]?.id ?? lots[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyKey = useStableIdempotencyKey("blend-ui");

  const selected = versions.find((v) => v.id === versionId);
  const need = selected?.ingredientCount ?? 2;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const lotsPayload =
      need <= 1
        ? [{ roastedLotId: lotA, unitCostPerGramMinor: 10 }]
        : [
            { roastedLotId: lotA, unitCostPerGramMinor: 10 },
            { roastedLotId: lotB, unitCostPerGramMinor: 12 },
          ];
    try {
      const res = await fetch("/api/production-runs/blend-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipeVersionId: versionId,
          title,
          targetInputGrams: Math.round(Number(targetKg) * 1000),
          lots: lotsPayload,
          idempotencyKey,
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
      router.refresh();
    } catch {
      setError(explainHttpFailure(500));
    } finally {
      setBusy(false);
    }
  }

  if (versions.length === 0 || lots.length === 0) {
    return (
      <FormAlert tone="info" title="暂不可拼配">
        需要已发布的烘焙后拼配配方，以及至少一个熟豆散豆 Lot。
      </FormAlert>
    );
  }

  return (
    <form className="flex max-w-xl flex-col gap-4" onSubmit={onSubmit}>
      {error ? (
        <FormAlert tone="danger" title="拼配失败">
          {error}
        </FormAlert>
      ) : null}
      <Field label="已发布配方版本">
        <NativeSelect
          className="min-h-11"
          value={versionId}
          onChange={(e) => setVersionId(e.target.value)}
        >
          {versions.map((v) => (
            <option key={v.id} value={v.id}>
              {v.recipeName} · {v.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="标题">
        <Input
          className="min-h-11"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
      </Field>
      <Field label="目标投入 (kg)">
        <Input
          className="min-h-11 tabular-nums"
          type="number"
          step="0.01"
          min="0.01"
          value={targetKg}
          onChange={(e) => setTargetKg(e.target.value)}
          required
        />
      </Field>
      <Field label="熟豆 Lot（组分 1）">
        <NativeSelect
          className="min-h-11"
          value={lotA}
          onChange={(e) => setLotA(e.target.value)}
        >
          {lots.map((l) => (
            <option key={l.id} value={l.id}>
              {l.lotCode} · 可用 {(l.onHandGrams / 1000).toFixed(2)} kg
            </option>
          ))}
        </NativeSelect>
      </Field>
      {need > 1 ? (
        <Field label="熟豆 Lot（组分 2）">
          <NativeSelect
            className="min-h-11"
            value={lotB}
            onChange={(e) => setLotB(e.target.value)}
          >
            {lots.map((l) => (
              <option key={l.id} value={l.id}>
                {l.lotCode} · 可用 {(l.onHandGrams / 1000).toFixed(2)} kg
              </option>
            ))}
          </NativeSelect>
        </Field>
      ) : null}
      <Button type="submit" className="min-h-11" disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : null}
        执行烘焙后拼配
      </Button>
    </form>
  );
}

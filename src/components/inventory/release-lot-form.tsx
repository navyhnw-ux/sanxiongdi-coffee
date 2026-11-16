"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import type { Location } from "@/domain/catalog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { MetricValue } from "@/components/ui/metric";
import { NativeSelect } from "@/components/ui/native-select";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import { formatWeightGrams } from "@/lib/format";
import { useStableIdempotencyKey } from "@/lib/idempotency-key";

export function ReleaseLotForm({
  lotId,
  locationId,
  pendingGrams,
  locations,
}: {
  lotId: string;
  locationId: string;
  pendingGrams: number;
  locations: Location[];
}) {
  const router = useRouter();
  const [grams, setGrams] = useState(String(pendingGrams));
  const [loc, setLoc] = useState(locationId);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const idempotencyKey = useStableIdempotencyKey(`release-${lotId}`);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    const quantityGrams = Number(grams);
    if (!Number.isInteger(quantityGrams) || quantityGrams <= 0) {
      setSaving(false);
      setError("放行数量须为正整数克。");
      return;
    }

    try {
      const res = await fetch("/api/inventory/release", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          greenBeanLotId: lotId,
          locationId: loc,
          quantityGrams,
          idempotencyKey,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setSaving(false);
        setError(
          res.status >= 500
            ? explainHttpFailure(res.status, json.error?.message)
            : explainDomainError(json.error?.code, json.error?.message),
        );
        return;
      }
      router.refresh();
    } catch (err) {
      setSaving(false);
      setError(
        err instanceof Error
          ? `网络中断：${err.message}。质量放行需联网确认。`
          : "网络中断：质量放行需联网确认。",
      );
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4 border border-border px-4 py-4"
      aria-busy={saving}
    >
      <div className="space-y-1">
        <h2 className="text-base font-medium text-foreground">质量放行</h2>
        <p className="text-sm text-text-secondary">
          将待检转为已放行，不改变实物在库。当前待检{" "}
          <MetricValue size="sm">{formatWeightGrams(pendingGrams)}</MetricValue>
          。
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="放行数量（克）" htmlFor="release-grams">
          <Input
            id="release-grams"
            type="number"
            min={1}
            step={1}
            value={grams}
            onChange={(e) => setGrams(e.target.value)}
            className="min-h-11 tabular-nums"
            required
            disabled={saving}
          />
        </Field>
        <Field label="仓位" htmlFor="release-location">
          <NativeSelect
            id="release-location"
            className="min-h-11"
            value={loc}
            onChange={(e) => setLoc(e.target.value)}
            disabled={saving}
          >
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      {error ? (
        <FormAlert tone="danger" title="无法完成质量放行">
          {error}
        </FormAlert>
      ) : null}
      {saving ? (
        <FormAlert tone="info" title="正在过账">
          正在更新质量状态与库存流水，请勿重复提交。
        </FormAlert>
      ) : null}
      <Button
        type="submit"
        className="min-h-11 gap-2 bg-primary text-text-on-primary hover:bg-primary-hover"
        disabled={saving}
      >
        {saving ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden />
            放行中…
          </>
        ) : (
          <>
            确认放行{" "}
            <MetricValue size="sm" className="text-text-on-primary">
              {grams || "—"} g
            </MetricValue>
          </>
        )}
      </Button>
    </form>
  );
}

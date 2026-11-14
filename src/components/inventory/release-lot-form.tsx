"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Location } from "@/domain/catalog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MetricValue } from "@/components/ui/metric";
import { NativeSelect } from "@/components/ui/native-select";
import { formatWeightGrams } from "@/lib/format";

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

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const quantityGrams = Number(grams);
    const res = await fetch("/api/inventory/release", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        greenBeanLotId: lotId,
        locationId: loc,
        quantityGrams,
        idempotencyKey: `release-${lotId}-${loc}-${quantityGrams}-${Date.now()}`,
      }),
    });
    const json = await res.json();
    setSaving(false);
    if (!json.ok) {
      setError(json.error?.message ?? "放行失败");
      return;
    }
    router.refresh();
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4 rounded-xl border border-border/80 bg-card/80 p-4"
    >
      <div className="space-y-1">
        <h2 className="text-base font-medium text-foreground">质量放行</h2>
        <p className="text-sm text-muted-foreground">
          将待检数量转为已放行；不改变实物在库。当前待检{" "}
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
            className="tabular-nums"
            required
          />
        </Field>
        <Field label="仓位" htmlFor="release-location">
          <NativeSelect
            id="release-location"
            value={loc}
            onChange={(e) => setLoc(e.target.value)}
          >
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" className="min-h-11" disabled={saving}>
        {saving ? (
          "提交中…"
        ) : (
          <>
            确认放行{" "}
            <MetricValue size="sm" className="text-primary-foreground">
              {grams || "—"} g
            </MetricValue>
          </>
        )}
      </Button>
    </form>
  );
}

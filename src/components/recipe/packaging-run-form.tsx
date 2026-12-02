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

type BomOpt = {
  id: string;
  skuCode: string;
  skuName: string;
  netWeightGrams: number;
};
type LotOpt = { id: string; lotCode: string; onHandGrams: number };

export function PackagingRunForm({
  boms,
  lots,
  mode = "web",
}: {
  boms: BomOpt[];
  lots: LotOpt[];
  mode?: "web" | "tablet";
}) {
  const router = useRouter();
  const [bomId, setBomId] = useState(boms[0]?.id ?? "");
  const [lotId, setLotId] = useState(lots[0]?.id ?? "");
  const [title, setTitle] = useState("包装生产");
  const [bags, setBags] = useState("4");
  const [lossGrams, setLossGrams] = useState("0");
  const [lossReason, setLossReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyKey = useStableIdempotencyKey("pack-ui");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const goodBags = Number(bags);
    const loss = Number(lossGrams);
    try {
      const res = await fetch("/api/production-runs/packaging", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          packagingBomId: bomId,
          roastedLotId: lotId,
          title,
          targetBags: goodBags,
          goodBags,
          lossGrams: loss,
          lossReason: loss > 0 ? lossReason : null,
          roastedUnitCostPerGramMinor: 14,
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

  if (boms.length === 0 || lots.length === 0) {
    return (
      <FormAlert tone="info" title="暂不可包装">
        需要包装 BOM 与可用熟豆散豆库存。
      </FormAlert>
    );
  }

  return (
    <form className={mode === "tablet" ? "flex w-full max-w-3xl flex-col gap-5" : "flex max-w-xl flex-col gap-4"} onSubmit={onSubmit}>
      {error ? (
        <FormAlert tone="danger" title="包装失败">
          {error}
        </FormAlert>
      ) : null}
      <Field label="包装 BOM / SKU">
        <NativeSelect
          className={mode === "tablet" ? "min-h-14 text-lg" : "min-h-11"}
          value={bomId}
          onChange={(e) => setBomId(e.target.value)}
        >
          {boms.map((b) => (
            <option key={b.id} value={b.id}>
              {b.skuName} · {b.netWeightGrams}g
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="散豆 Lot">
        <NativeSelect
          className={mode === "tablet" ? "min-h-14 text-lg" : "min-h-11"}
          value={lotId}
          onChange={(e) => setLotId(e.target.value)}
        >
          {lots.map((l) => (
            <option key={l.id} value={l.id}>
              {l.lotCode} · {(l.onHandGrams / 1000).toFixed(2)} kg
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="标题">
        <Input
          className={mode === "tablet" ? "min-h-14 text-lg" : "min-h-11"}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
      </Field>
      <Field label="合格袋数">
        <Input
          className={mode === "tablet" ? "min-h-14 text-lg tabular-nums" : "min-h-11 tabular-nums"}
          type="number"
          min="1"
          step="1"
          value={bags}
          onChange={(e) => setBags(e.target.value)}
          required
        />
      </Field>
      <Field label="损耗克数（破袋/超差/残留须填原因）">
        <Input
          className={mode === "tablet" ? "min-h-14 text-lg tabular-nums" : "min-h-11 tabular-nums"}
          type="number"
          min="0"
          step="1"
          value={lossGrams}
          onChange={(e) => setLossGrams(e.target.value)}
        />
      </Field>
      {Number(lossGrams) > 0 ? (
        <Field label="损耗原因">
          <Input
            className={mode === "tablet" ? "min-h-14 text-lg" : "min-h-11"}
            value={lossReason}
            onChange={(e) => setLossReason(e.target.value)}
            required
            placeholder="例如：破袋"
          />
        </Field>
      ) : null}
      <Button type="submit" className={mode === "tablet" ? "min-h-14 text-lg" : "min-h-11"} disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : null}
        执行包装（扣减散豆与包材）
      </Button>
    </form>
  );
}

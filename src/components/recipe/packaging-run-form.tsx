"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2 } from "lucide-react";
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
  allowedLossBps: number;
};
type LotOpt = { id: string; lotCode: string; onHandGrams: number };
type Allocation = { lotId: string; grams: string };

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
  const [title, setTitle] = useState("包装生产");
  const [bags, setBags] = useState("4");
  const [lossGrams, setLossGrams] = useState("0");
  const [lossReason, setLossReason] = useState("");
  const [allocations, setAllocations] = useState<Allocation[]>(() => lots[0] ? [{ lotId: lots[0].id, grams: "" }] : []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyKey = useStableIdempotencyKey("pack-ui");

  const selectedBom = boms.find((item) => item.id === bomId);
  const goodBags = Number(bags);
  const loss = Number(lossGrams);
  const baseCoffeeGrams = selectedBom && Number.isInteger(goodBags) && goodBags > 0
    ? goodBags * selectedBom.netWeightGrams
    : 0;
  const allowedLossGrams = selectedBom
    ? Math.floor((baseCoffeeGrams * selectedBom.allowedLossBps) / 10000)
    : 0;
  const lossValid = Number.isInteger(loss) && loss >= 0 && loss <= allowedLossGrams;
  const coffeeNeeded = lossValid ? baseCoffeeGrams + loss : 0;
  const allocatedGrams = allocations.reduce((sum, item) => sum + (Number(item.grams) || 0), 0);
  const selectedIds = new Set(allocations.map((item) => item.lotId));
  const allocationValid = allocations.length > 0 && allocations.every((item) => {
    const lot = lots.find((candidate) => candidate.id === item.lotId);
    const grams = Number(item.grams);
    return Boolean(lot) && Number.isInteger(grams) && grams > 0 && grams <= (lot?.onHandGrams ?? 0);
  });
  const totalValid = allocationValid && allocatedGrams === coffeeNeeded;
  const remainingGrams = Math.max(0, coffeeNeeded - allocatedGrams);
  const canAddLot = lots.some((lot) => !selectedIds.has(lot.id));

  const availableFor = (lotId: string) => lots.find((lot) => lot.id === lotId)?.onHandGrams ?? 0;
  const updateAllocation = (index: number, patch: Partial<Allocation>) => {
    setAllocations((current) => current.map((item, i) => i === index ? { ...item, ...patch } : item));
  };
  const addAllocation = () => {
    const next = lots.find((lot) => !selectedIds.has(lot.id));
    if (!next) return;
    setAllocations((current) => [...current, { lotId: next.id, grams: "" }]);
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !totalValid || !selectedBom) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/production-runs/packaging", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          packagingBomId: bomId,
          roastedLotInputs: allocations.map((item) => ({
            roastedLotId: item.lotId,
            quantityGrams: Number(item.grams),
          })),
          title,
          targetBags: goodBags,
          goodBags,
          lossGrams: loss,
          lossReason: loss > 0 ? lossReason : null,
          idempotencyKey,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(explainDomainError(json.error?.code, json.error?.message) || explainHttpFailure(res.status));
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
    return <FormAlert tone="info" title="暂不可包装">需要包装 BOM 与可用熟豆散豆库存。</FormAlert>;
  }

  const controlClass = mode === "tablet" ? "min-h-14 text-lg" : "min-h-11";
  return (
    <form className={mode === "tablet" ? "flex w-full max-w-3xl flex-col gap-5" : "flex max-w-xl flex-col gap-4"} onSubmit={onSubmit}>
      {error ? <FormAlert tone="danger" title="包装失败">{error}</FormAlert> : null}
      <Field label="包装 BOM / SKU">
        <NativeSelect className={controlClass} value={bomId} onChange={(e) => setBomId(e.target.value)}>
          {boms.map((b) => <option key={b.id} value={b.id}>{b.skuName} · {b.netWeightGrams}g</option>)}
        </NativeSelect>
      </Field>
      <Field label="标题">
        <Input className={controlClass} value={title} onChange={(e) => setTitle(e.target.value)} required />
      </Field>
      <Field label="合格袋数">
        <Input className={controlClass + " tabular-nums"} type="number" min="1" step="1" value={bags} onChange={(e) => setBags(e.target.value)} required />
      </Field>
      <Field label="损耗克数（须在 BOM 允许范围内）">
        <Input className={controlClass + " tabular-nums"} type="number" min="0" step="1" value={lossGrams} onChange={(e) => setLossGrams(e.target.value)} />
      </Field>
      {selectedBom ? <p className="text-sm text-text-tertiary">该 BOM 允许损耗上限：{allowedLossGrams.toLocaleString()} g</p> : null}
      {!lossValid ? <p className="text-sm text-destructive">损耗须为非负整数，且不能超过 BOM 允许上限。</p> : null}
      {loss > 0 ? (
        <Field label="损耗原因">
          <Input className={controlClass} value={lossReason} onChange={(e) => setLossReason(e.target.value)} required placeholder="例如：破袋、残留" />
        </Field>
      ) : null}
      <section className="flex flex-col gap-3 rounded-lg border border-border p-3" aria-label="熟豆批次投入">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-foreground">熟豆批次投入</h3>
            <p className="text-xs text-text-tertiary">成本提示：当前熟豆批次尚未关联可核实的单位成本，包装成本报表可能低估；请勿将本次成本视为完整核算结果。</p>
            <p className="text-sm text-text-tertiary">应投入 {coffeeNeeded.toLocaleString()} g（含登记损耗）</p>
          </div>
          <Button type="button" variant="outline" className={controlClass} onClick={addAllocation} disabled={!canAddLot}>
            <Plus className="mr-1 size-4" /> 添加批次
          </Button>
        </div>
        {allocations.map((item, index) => (
          <div key={item.lotId} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(120px,0.7fr)_auto]">
            <Field label={`批次 ${index + 1}`}>
              <NativeSelect className={controlClass} value={item.lotId} onChange={(e) => updateAllocation(index, { lotId: e.target.value, grams: "" })}>
                {lots.filter((lot) => lot.id === item.lotId || !selectedIds.has(lot.id)).map((lot) => (
                  <option key={lot.id} value={lot.id}>{lot.lotCode} · 可用 {(lot.onHandGrams / 1000).toFixed(2)} kg</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="投入克数">
              <Input className={controlClass + " tabular-nums"} type="number" min="1" max={availableFor(item.lotId)} step="1" value={item.grams} onChange={(e) => updateAllocation(index, { grams: e.target.value })} placeholder="输入克数" />
            </Field>
            <Button type="button" variant="outline" className={controlClass} onClick={() => setAllocations((current) => current.filter((_, i) => i !== index))} disabled={allocations.length === 1} aria-label="移除批次">
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-3 text-sm">
          <span className="text-text-tertiary">已分配 {allocatedGrams.toLocaleString()} g</span>
          <strong className={totalValid ? "text-foreground" : "text-destructive"}>
            {totalValid ? "投入量匹配" : allocatedGrams < coffeeNeeded ? `还差 ${remainingGrams.toLocaleString()} g` : `超出 ${(allocatedGrams - coffeeNeeded).toLocaleString()} g`}
          </strong>
        </div>
        {!allocationValid && allocations.length > 0 ? <p className="text-sm text-destructive">请检查批次、正整数克数及该批次可用库存。</p> : null}
      </section>
      <Button type="submit" className={controlClass} disabled={busy || !lossValid || !totalValid || !title.trim() || (loss > 0 && !lossReason.trim())}>
        {busy ? <Loader2 className="animate-spin" /> : null}
        执行包装（扣减散豆与包材）
      </Button>
    </form>
  );
}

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

type CustomerOpt = { id: string; name: string };
type SkuOpt = { id: string; code: string; name: string };

export function NewOrderForm({
  customers,
  skus,
}: {
  customers: CustomerOpt[];
  skus: SkuOpt[];
}) {
  const router = useRouter();
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? "");
  const [skuId, setSkuId] = useState(skus[0]?.id ?? "");
  const [bags, setBags] = useState("2");
  const [priceYuan, setPriceYuan] = useState("68");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId,
          items: [
            {
              skuId,
              quantityBags: Number(bags),
              unitPriceMinor: Math.round(Number(priceYuan) * 100),
            },
          ],
          isDemo: true,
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
      router.push(`/commerce/orders/${json.value.order.id}`);
      router.refresh();
    } catch {
      setError(explainHttpFailure(500));
    } finally {
      setBusy(false);
    }
  }

  if (customers.length === 0 || skus.length === 0) {
    return (
      <FormAlert tone="info" title="暂不可下单">
        需要客户与 SKU。请先打开经营页以加载演示目录。
      </FormAlert>
    );
  }

  return (
    <form className="flex max-w-xl flex-col gap-4" onSubmit={onSubmit}>
      {error ? (
        <FormAlert tone="danger" title="创建失败">
          {error}
        </FormAlert>
      ) : null}
      <Field label="客户">
        <NativeSelect
          className="min-h-11"
          value={customerId}
          onChange={(e) => setCustomerId(e.target.value)}
        >
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="SKU">
        <NativeSelect
          className="min-h-11"
          value={skuId}
          onChange={(e) => setSkuId(e.target.value)}
        >
          {skus.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.code}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="袋数">
        <Input
          className="min-h-11 tabular-nums"
          type="number"
          min="1"
          value={bags}
          onChange={(e) => setBags(e.target.value)}
          required
        />
      </Field>
      <Field label="单价（元，内部管理用）">
        <Input
          className="min-h-11 tabular-nums"
          type="number"
          min="0"
          step="0.01"
          value={priceYuan}
          onChange={(e) => setPriceYuan(e.target.value)}
        />
      </Field>
      <Button type="submit" className="min-h-11" disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : null}
        保存草稿订单
      </Button>
    </form>
  );
}

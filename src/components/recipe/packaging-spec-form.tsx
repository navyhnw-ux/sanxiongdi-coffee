"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";

export function PackagingSpecForm({ recipeId, versionId }: { recipeId: string; versionId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const response = await fetch(`/api/recipes/${encodeURIComponent(recipeId)}/packaging`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipeVersionId: versionId,
          skuCode: fields.get("skuCode"),
          skuName: fields.get("skuName"),
          netWeightGrams: Number(fields.get("netWeightGrams")),
          materialCode: fields.get("materialCode"),
          materialName: fields.get("materialName"),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        setError(result.error?.message ?? "无法保存包装规格，请稍后重试。");
        return;
      }
      form.reset();
      setSaved(true);
      router.refresh();
    } catch {
      setError("无法保存包装规格，请稍后重试。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="border-t border-border pt-4">
      <summary className="cursor-pointer text-sm font-semibold">新增包装规格</summary>
      <form className="mt-4 grid max-w-xl gap-3" onSubmit={submit}>
        {error && <FormAlert tone="danger" title="规格未保存">{error}</FormAlert>}
        {saved && <p role="status" className="text-sm">包装规格已保存。</p>}
        <Field label="规格编码"><Input name="skuCode" maxLength={64} required /></Field>
        <Field label="规格名称"><Input name="skuName" maxLength={120} required /></Field>
        <Field label="净含量（克）"><Input name="netWeightGrams" type="number" min={1} max={100000} step={1} required /></Field>
        <Field label="包材编码"><Input name="materialCode" maxLength={64} required /></Field>
        <Field label="包材名称"><Input name="materialName" maxLength={120} required /></Field>
        <Button type="submit" disabled={busy}>{busy ? "保存中…" : "保存规格"}</Button>
      </form>
    </details>
  );
}

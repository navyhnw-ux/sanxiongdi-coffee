"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";

type Customer = { id: string; name: string };

export function NewCustomerForm({ onCreated }: { onCreated: (customer: Customer) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: String(form.get("code") ?? "").trim(),
          name: String(form.get("name") ?? "").trim(),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        setError(result.error?.message ?? "无法保存客户，请稍后重试。");
        return;
      }
      onCreated(result.value);
    } catch {
      setError("无法保存客户，请稍后重试。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex max-w-xl flex-col gap-3">
      <h2 className="text-base font-semibold">新增客户</h2>
      {error && <FormAlert tone="danger" title="客户未保存">{error}</FormAlert>}
      <Field label="客户编码"><Input name="code" required maxLength={64} /></Field>
      <Field label="客户名称"><Input name="name" required maxLength={120} /></Field>
      <Button type="submit" disabled={busy}>{busy ? "保存中…" : "保存客户"}</Button>
    </form>
  );
}

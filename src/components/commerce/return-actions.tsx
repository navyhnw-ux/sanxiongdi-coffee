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

type LotOpt = { id: string; lotCode: string };
type ReturnRow = { id: string; status: string };

export function ReturnWorkspace({
  lots,
  pending,
}: {
  lots: LotOpt[];
  pending: ReturnRow[];
}) {
  const router = useRouter();
  const [lotId, setLotId] = useState(lots[0]?.id ?? "");
  const [bags, setBags] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const receiveKey = useStableIdempotencyKey("ret-ui");

  async function receive() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/returns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lines: [{ finishedLotId: lotId, quantityBags: Number(bags) }],
          idempotencyKey: receiveKey,
          isDemo: true,
          notes: "演示退货待检",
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

  async function resolve(id: string, decision: "released" | "rejected") {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/returns/${id}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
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

  return (
    <div className="flex flex-col gap-6">
      {error ? (
        <FormAlert tone="danger" title="操作失败">
          {error}
        </FormAlert>
      ) : null}

      <section className="flex max-w-xl flex-col gap-3">
        <h2 className="text-sm font-semibold text-foreground">登记退货</h2>
        <p className="text-xs text-text-tertiary">
          退货先进入待检，不自动回到可售库存。
        </p>
        <Field label="成品 Lot">
          <NativeSelect
            className="min-h-11"
            value={lotId}
            onChange={(e) => setLotId(e.target.value)}
          >
            {lots.map((l) => (
              <option key={l.id} value={l.id}>
                {l.lotCode}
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
          />
        </Field>
        <Button
          className="min-h-11"
          disabled={busy || lots.length === 0}
          onClick={() => void receive()}
        >
          {busy ? <Loader2 className="animate-spin" /> : null}
          收货待检
        </Button>
      </section>

      {pending.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-foreground">待检裁决</h2>
          <ul className="divide-y divide-border border border-border">
            {pending.map((r) => (
              <li
                key={r.id}
                className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="text-sm font-medium tabular-nums text-foreground">
                  {r.id.slice(0, 8)}…
                </span>
                <div className="flex flex-wrap gap-2">
                  <Button
                    className="min-h-11"
                    disabled={busy}
                    onClick={() => void resolve(r.id, "released")}
                  >
                    放行回可售
                  </Button>
                  <Button
                    variant="outline"
                    className="min-h-11"
                    disabled={busy}
                    onClick={() => void resolve(r.id, "rejected")}
                  >
                    判不合格
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

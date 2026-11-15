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

type LotOpt = { id: string; lotCode: string; onHandBags: number };
type DocOpt = { id: string; label: string };

export function StocktakeWorkspace({
  lots,
  reversibleDocs,
}: {
  lots: LotOpt[];
  reversibleDocs: DocOpt[];
}) {
  const router = useRouter();
  const [lotId, setLotId] = useState(lots[0]?.id ?? "");
  const [counted, setCounted] = useState(
    String(lots[0]?.onHandBags ?? 0),
  );
  const [reason, setReason] = useState("");
  const [docId, setDocId] = useState(reversibleDocs[0]?.id ?? "");
  const [revReason, setRevReason] = useState("入库重量填错");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const reverseKey = useStableIdempotencyKey("rev-ui");

  async function createAndPost() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const create = await fetch("/api/stocktakes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isDemo: true,
          lines: [
            {
              finishedLotId: lotId,
              countedQty: Number(counted),
              reason: reason || null,
            },
          ],
        }),
      });
      const created = await create.json();
      if (!create.ok || !created.ok) {
        setError(
          explainDomainError(created.error?.code, created.error?.message) ||
            explainHttpFailure(create.status),
        );
        return;
      }
      const post = await fetch(`/api/stocktakes/${created.value.id}/post`, {
        method: "POST",
      });
      const posted = await post.json();
      if (!post.ok || !posted.ok) {
        setError(
          explainDomainError(posted.error?.code, posted.error?.message) ||
            explainHttpFailure(post.status),
        );
        return;
      }
      setInfo(`盘点已过账：${posted.value.code}`);
      router.refresh();
    } catch {
      setError(explainHttpFailure(500));
    } finally {
      setBusy(false);
    }
  }

  async function reverseDoc() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch(`/api/inventory/documents/${docId}/reverse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: revReason,
          idempotencyKey: reverseKey,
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
      setInfo("生豆单据冲销已过账");
      router.refresh();
    } catch {
      setError(explainHttpFailure(500));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      {error ? (
        <FormAlert tone="danger" title="失败">
          {error}
        </FormAlert>
      ) : null}
      {info ? (
        <FormAlert tone="info" title="完成">
          {info}
        </FormAlert>
      ) : null}

      <section className="flex max-w-xl flex-col gap-3">
        <h2 className="text-sm font-semibold text-foreground">成品盘点</h2>
        <p className="text-xs text-text-tertiary">
          盘点不能直接覆盖余额；过账后写调整流水。有差异须填原因。
        </p>
        <Field label="成品 Lot">
          <NativeSelect
            className="min-h-11"
            value={lotId}
            onChange={(e) => {
              setLotId(e.target.value);
              const lot = lots.find((l) => l.id === e.target.value);
              if (lot) setCounted(String(lot.onHandBags));
            }}
          >
            {lots.map((l) => (
              <option key={l.id} value={l.id}>
                {l.lotCode} · 账面 {l.onHandBags} 袋
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="实盘袋数">
          <Input
            className="min-h-11 tabular-nums"
            type="number"
            min="0"
            value={counted}
            onChange={(e) => setCounted(e.target.value)}
          />
        </Field>
        <Field label="差异原因（有差异时必填）">
          <Input
            className="min-h-11"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="例如：破袋"
          />
        </Field>
        <Button
          className="min-h-11"
          disabled={busy || lots.length === 0}
          onClick={() => void createAndPost()}
        >
          {busy ? <Loader2 className="animate-spin" /> : null}
          创建并过账盘点
        </Button>
      </section>

      <section className="flex max-w-xl flex-col gap-3">
        <h2 className="text-sm font-semibold text-foreground">生豆单据冲销</h2>
        <p className="text-xs text-text-tertiary">
          已过账单据不可删除；冲销生成反向流水。
        </p>
        {reversibleDocs.length === 0 ? (
          <p className="text-sm text-text-secondary">暂无可冲销的已过账单据。</p>
        ) : (
          <>
            <Field label="单据">
              <NativeSelect
                className="min-h-11"
                value={docId}
                onChange={(e) => setDocId(e.target.value)}
              >
                {reversibleDocs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="冲销原因">
              <Input
                className="min-h-11"
                value={revReason}
                onChange={(e) => setRevReason(e.target.value)}
                required
              />
            </Field>
            <Button
              variant="outline"
              className="min-h-11"
              disabled={busy}
              onClick={() => void reverseDoc()}
            >
              {busy ? <Loader2 className="animate-spin" /> : null}
              冲销过账
            </Button>
          </>
        )}
      </section>
    </div>
  );
}

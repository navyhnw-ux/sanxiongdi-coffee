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

type Item = {
  id: string;
  quantityBags: number;
  shippedBags: number;
  reservedBags: number;
  skuName: string;
};

type LotOpt = { id: string; lotCode: string; availableBags: number };

export function OrderActions({
  orderId,
  status,
  items,
  lots,
}: {
  orderId: string;
  status: string;
  items: Item[];
  lots: LotOpt[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [itemId, setItemId] = useState(items[0]?.id ?? "");
  const [lotId, setLotId] = useState(lots[0]?.id ?? "");
  const [bags, setBags] = useState("1");
  const [reservationId, setReservationId] = useState<string | null>(null);
  const [shipBags, setShipBags] = useState("1");
  const reserveKey = useStableIdempotencyKey(`res-ui-${orderId}`);
  const shipKey = useStableIdempotencyKey(`ship-ui-${orderId}`);

  async function run(
    path: string,
    body?: unknown,
    method: "POST" = "POST",
  ) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(path, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(
          explainDomainError(json.error?.code, json.error?.message) ||
            explainHttpFailure(res.status),
        );
        return null;
      }
      router.refresh();
      return json.value;
    } catch {
      setError(explainHttpFailure(500));
      return null;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <FormAlert tone="danger" title="操作失败">
          {error}
        </FormAlert>
      ) : null}

      {status === "draft" ? (
        <Button
          className="min-h-11"
          disabled={busy}
          onClick={() => void run(`/api/orders/${orderId}/confirm`)}
        >
          {busy ? <Loader2 className="animate-spin" /> : null}
          确认订单
        </Button>
      ) : null}

      {status === "confirmed" || status === "partially_shipped" ? (
        <>
          <div className="flex flex-col gap-3 border-y border-border py-4">
            <h3 className="font-medium">预留成品</h3>
            <Field label="订单行">
              <NativeSelect
                className="min-h-11"
                value={itemId}
                onChange={(e) => setItemId(e.target.value)}
              >
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.skuName} · 订 {i.quantityBags} / 已出 {i.shippedBags} /
                    预留 {i.reservedBags}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="成品 Lot（须已放行）">
              <NativeSelect
                className="min-h-11"
                value={lotId}
                onChange={(e) => setLotId(e.target.value)}
              >
                {lots.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.lotCode} · 可用 {l.availableBags} 袋
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="预留袋数">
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
              onClick={async () => {
                const value = await run(`/api/orders/${orderId}/reserve`, {
                  orderItemId: itemId,
                  finishedLotId: lotId,
                  quantityBags: Number(bags),
                  idempotencyKey: reserveKey,
                });
                if (value?.reservationId) {
                  setReservationId(value.reservationId);
                }
              }}
            >
              {busy ? <Loader2 className="animate-spin" /> : null}
              预留库存
            </Button>
          </div>

          <div className="flex flex-col gap-3 border-b border-border pb-4">
            <h3 className="font-medium">部分出库</h3>
            <p className="text-xs text-text-tertiary">
              须先预留；累计出库不得超过订购数量。
              {reservationId
                ? ` 最近预留：${reservationId.slice(0, 8)}…`
                : " 请先完成预留。"}
            </p>
            <Field label="本次出库袋数">
              <Input
                className="min-h-11 tabular-nums"
                type="number"
                min="1"
                value={shipBags}
                onChange={(e) => setShipBags(e.target.value)}
                disabled={busy}
              />
            </Field>
            <Button
              className="min-h-11"
              disabled={busy || !reservationId}
              onClick={() =>
                void run("/api/shipments", {
                  orderId,
                  idempotencyKey: shipKey,
                  lines: [
                    {
                      orderItemId: itemId,
                      finishedLotId: lotId,
                      reservationId,
                      quantityBags: Number(shipBags),
                    },
                  ],
                })
              }
            >
              {busy ? <Loader2 className="animate-spin" /> : null}
              过账出库
            </Button>
          </div>
        </>
      ) : null}

      {status !== "cancelled" && status !== "completed" ? (
        <Button
          variant="outline"
          className="min-h-11"
          disabled={busy}
          onClick={() => void run(`/api/orders/${orderId}/cancel`)}
        >
          取消订单（释放未出库预留）
        </Button>
      ) : null}
    </div>
  );
}

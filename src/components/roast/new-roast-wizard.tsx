"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import type { GreenLotListItem, Location, RoasterMachine } from "@/domain/catalog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { MetricValue } from "@/components/ui/metric";
import { NativeSelect } from "@/components/ui/native-select";
import { StatusBadge } from "@/components/ui/status-badge";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import { formatWeightGrams } from "@/lib/format";
import { calculateAvailableQty } from "@/domain/inventory";

type Step = 1 | 2 | 3 | 4;

function availableGrams(lot: GreenLotListItem, locationId: string) {
  const bal = lot.balances.find((b) => b.locationId === locationId);
  if (!bal) return 0;
  const avail = calculateAvailableQty(bal.releasedQty, bal.reservedQty);
  return avail.ok ? avail.value : 0;
}

export function NewRoastWizard({
  lots,
  locations,
  machines,
}: {
  lots: GreenLotListItem[];
  locations: Location[];
  machines: RoasterMachine[];
}) {
  const router = useRouter();
  const defaultLocation = locations.find((l) => l.isDefault) ?? locations[0];
  const [step, setStep] = useState<Step>(1);
  const [lotId, setLotId] = useState(lots[0]?.id ?? "");
  const [locationId, setLocationId] = useState(defaultLocation?.id ?? "");
  const [machineId, setMachineId] = useState(machines[0]?.id ?? "");
  const [operatorName, setOperatorName] = useState("");
  const [plannedKg, setPlannedKg] = useState("5");
  const [targetNotes, setTargetNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<"idle" | "creating" | "issuing" | "starting">(
    "idle",
  );

  const selectedLot = lots.find((l) => l.id === lotId);
  const plannedGrams = useMemo(() => {
    const kg = Number(plannedKg);
    if (!Number.isFinite(kg) || kg <= 0) return null;
    return Math.round(kg * 1000);
  }, [plannedKg]);

  const avail = selectedLot && locationId ? availableGrams(selectedLot, locationId) : 0;
  const busy = phase !== "idle";

  async function createDraft() {
    if (plannedGrams == null || !lotId || !locationId) {
      setError("请选择 Lot、仓位并填写有效计划投豆量（kg）。");
      return null;
    }
    if (plannedGrams > avail) {
      setError(
        `可用已放行不足：可用 ${formatWeightGrams(avail)}，计划 ${formatWeightGrams(plannedGrams)}。请先放行库存或减少领料。`,
      );
      return null;
    }
    setPhase("creating");
    const res = await fetch("/api/roast-batches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        machineId: machineId || null,
        operatorName: operatorName || null,
        plannedInputGrams: plannedGrams,
        targetNotes: targetNotes || null,
        lines: [
          {
            greenBeanLotId: lotId,
            locationId,
            plannedGrams,
          },
        ],
      }),
    });
    const json = await res.json();
    if (!res.ok || !json.ok) {
      setPhase("idle");
      setError(
        res.status >= 500
          ? explainHttpFailure(res.status, json.error?.message)
          : explainDomainError(json.error?.code, json.error?.message),
      );
      return null;
    }
    setPhase("idle");
    return json.value as { batch: { id: string } };
  }

  async function onConfirmIssueAndMaybeStart(start: boolean) {
    setError(null);
    const draft = await createDraft();
    if (!draft) return;

    setPhase("issuing");
    const issueRes = await fetch(`/api/roast-batches/${draft.batch.id}/issue`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idempotencyKey: `ui-issue-${draft.batch.id}`,
      }),
    });
    const issueJson = await issueRes.json();
    if (!issueRes.ok || !issueJson.ok) {
      setPhase("idle");
      setError(
        explainDomainError(issueJson.error?.code, issueJson.error?.message),
      );
      router.push(`/production/roasts/${draft.batch.id}`);
      return;
    }

    if (start) {
      setPhase("starting");
      const startRes = await fetch(`/api/roast-batches/${draft.batch.id}/start`, {
        method: "POST",
      });
      const startJson = await startRes.json();
      if (!startRes.ok || !startJson.ok) {
        setPhase("idle");
        setError(
          explainDomainError(startJson.error?.code, startJson.error?.message),
        );
        router.push(`/production/roasts/${draft.batch.id}`);
        return;
      }
    }

    setPhase("idle");
    router.push(`/production/roasts/${draft.batch.id}`);
  }

  async function onSaveDraftOnly() {
    setError(null);
    const draft = await createDraft();
    if (!draft) return;
    router.push(`/production/roasts/${draft.batch.id}`);
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-6 md:px-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-2xl tracking-tight text-brand-ink md:text-3xl">
          新建烘焙
        </h1>
        <p className="text-sm text-muted-foreground">
          分步：选生豆 → 生产设置 → 确认领料 → 开始。确认前不扣库存。
        </p>
        <p className="text-xs text-muted-foreground">
          步骤 {step} / 4
        </p>
      </header>

      {error ? (
        <FormAlert tone="danger" title="无法继续">
          {error}
        </FormAlert>
      ) : null}

      {step === 1 && (
        <section className="flex flex-col gap-4 rounded-lg border border-border p-4">
          <h2 className="text-sm font-medium text-foreground">1. 选择生豆</h2>
          {lots.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              无可用 Lot。请先在库存完成入库与质量放行。
            </p>
          ) : (
            <>
              <Field label="生豆 Lot">
                <NativeSelect
                  value={lotId}
                  onChange={(e) => setLotId(e.target.value)}
                  className="min-h-11"
                >
                  {lots.map((lot) => (
                    <option key={lot.id} value={lot.id}>
                      {lot.profileName} · {lot.supplierLotCode}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="仓位">
                <NativeSelect
                  value={locationId}
                  onChange={(e) => setLocationId(e.target.value)}
                  className="min-h-11"
                >
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              {selectedLot && (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <StatusBadge label="已放行可用" tone="ok" />
                  <MetricValue>{formatWeightGrams(avail)}</MetricValue>
                  <span className="text-xs text-muted-foreground">
                    {selectedLot.originCountry}
                    {selectedLot.processMethod
                      ? ` · ${selectedLot.processMethod}`
                      : ""}
                  </span>
                </div>
              )}
            </>
          )}
          <div className="flex gap-2">
            <Button
              type="button"
              className="min-h-11"
              disabled={!lotId || lots.length === 0}
              onClick={() => setStep(2)}
            >
              下一步
            </Button>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="flex flex-col gap-4 rounded-lg border border-border p-4">
          <h2 className="text-sm font-medium text-foreground">2. 生产设置</h2>
          <Field label="烘焙机">
            <NativeSelect
              value={machineId}
              onChange={(e) => setMachineId(e.target.value)}
              className="min-h-11"
            >
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.capacityGrams
                    ? `（容量 ${formatWeightGrams(m.capacityGrams)}）`
                    : ""}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="操作者">
            <Input
              value={operatorName}
              onChange={(e) => setOperatorName(e.target.value)}
              placeholder="可选"
              className="min-h-11"
            />
          </Field>
          <Field label="计划投豆量（kg）" hint="内部按整数克过账；确认领料前不扣库存。">
            <Input
              inputMode="decimal"
              value={plannedKg}
              onChange={(e) => setPlannedKg(e.target.value)}
              className="min-h-11 tabular-nums"
            />
          </Field>
          <Field label="目标风味 / 用途">
            <Input
              value={targetNotes}
              onChange={(e) => setTargetNotes(e.target.value)}
              placeholder="可选备注"
              className="min-h-11"
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setStep(1)}
            >
              上一步
            </Button>
            <Button
              type="button"
              className="min-h-11"
              disabled={plannedGrams == null}
              onClick={() => setStep(3)}
            >
              下一步
            </Button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="flex flex-col gap-4 rounded-lg border border-border p-4">
          <h2 className="text-sm font-medium text-foreground">3. 确认领料</h2>
          <dl className="grid gap-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Lot</dt>
              <dd className="text-right">
                {selectedLot?.profileName} · {selectedLot?.supplierLotCode}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">计划领料</dt>
              <dd>
                <MetricValue>
                  {plannedGrams != null ? formatWeightGrams(plannedGrams) : "—"}
                </MetricValue>
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">当前可用</dt>
              <dd>
                <MetricValue>{formatWeightGrams(avail)}</MetricValue>
              </dd>
            </div>
          </dl>
          <p className="text-xs text-muted-foreground">
            确认后写入领料流水（roast_issue）并扣减可用已放行；实际投豆须另行记录，不可用领料量替代。
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={busy}
              onClick={() => setStep(2)}
            >
              上一步
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              disabled={busy}
              onClick={() => void onSaveDraftOnly()}
            >
              {phase === "creating" ? (
                <>
                  <Loader2 className="animate-spin" /> 保存中
                </>
              ) : (
                "仅保存草稿"
              )}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              disabled={busy}
              onClick={() => {
                setStep(4);
              }}
            >
              下一步（开始烘焙）
            </Button>
          </div>
        </section>
      )}

      {step === 4 && (
        <section className="flex flex-col gap-4 rounded-lg border border-border p-4">
          <h2 className="text-sm font-medium text-foreground">4. 开始烘焙</h2>
          <p className="text-sm text-muted-foreground">
            将确认领料并把状态改为「烘焙中」。确认后可在批次页记录 Charge / Drop
            与实际重量。
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={busy}
              onClick={() => setStep(3)}
            >
              上一步
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              disabled={busy}
              onClick={() => void onConfirmIssueAndMaybeStart(false)}
            >
              {phase === "issuing" || phase === "creating" ? (
                <>
                  <Loader2 className="animate-spin" /> 领料中
                </>
              ) : (
                "确认领料（就绪）"
              )}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              disabled={busy}
              onClick={() => void onConfirmIssueAndMaybeStart(true)}
            >
              {busy ? (
                <>
                  <Loader2 className="animate-spin" /> 处理中
                </>
              ) : (
                "确认领料并开始"
              )}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

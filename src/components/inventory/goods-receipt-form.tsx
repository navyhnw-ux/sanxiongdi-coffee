"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import type { GreenLotListItem, Location } from "@/domain/catalog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { MetricValue } from "@/components/ui/metric";
import { NativeSelect } from "@/components/ui/native-select";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";

type Mode = "existing" | "new_lot";

export function GoodsReceiptForm({
  lots,
  locations,
}: {
  lots: GreenLotListItem[];
  locations: Location[];
}) {
  const router = useRouter();
  const defaultLocation = locations.find((l) => l.isDefault) ?? locations[0];
  const [mode, setMode] = useState<Mode>(lots.length ? "existing" : "new_lot");
  const [lotId, setLotId] = useState(lots[0]?.id ?? "");
  const [locationId, setLocationId] = useState(defaultLocation?.id ?? "");
  const [quantityKg, setQuantityKg] = useState("10");
  const [qualityStatus, setQualityStatus] = useState<"pending" | "released">(
    "pending",
  );
  const [supplierName, setSupplierName] = useState("");
  const [profileName, setProfileName] = useState("");
  const [originCountry, setOriginCountry] = useState("");
  const [region, setRegion] = useState("");
  const [processMethod, setProcessMethod] = useState("水洗");
  const [variety, setVariety] = useState("");
  const [supplierLotCode, setSupplierLotCode] = useState("");
  const [moisturePercent, setMoisturePercent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<"idle" | "creating_lot" | "posting">(
    "idle",
  );

  const saving = phase !== "idle";

  const quantityGrams = useMemo(() => {
    const kg = Number(quantityKg);
    if (!Number.isFinite(kg) || kg <= 0) return null;
    return Math.round(kg * 1000);
  }, [quantityKg]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (quantityGrams === null) {
      setError("请输入有效入库重量（kg）。内部将换算为整数克后再过账。");
      return;
    }
    if (!locationId) {
      setError("请选择仓位后再过账。");
      return;
    }

    try {
      let targetLotId = lotId;
      if (mode === "new_lot") {
        setPhase("creating_lot");
        const lotRes = await fetch("/api/green-bean-lots", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "bundle",
            supplierName,
            profileName,
            originCountry,
            region: region || null,
            processMethod: processMethod || null,
            variety: variety || null,
            supplierLotCode,
            moisturePercent: moisturePercent ? Number(moisturePercent) : null,
            moistureMethod: moisturePercent ? "实测" : null,
          }),
        });
        const lotJson = await lotRes.json();
        if (!lotRes.ok || !lotJson.ok) {
          setPhase("idle");
          setError(
            explainDomainError(
              lotJson.error?.code,
              lotJson.error?.message,
            ),
          );
          return;
        }
        targetLotId = lotJson.value.lot.id as string;
      }

      if (!targetLotId) {
        setPhase("idle");
        setError("请选择已有 Lot，或切换到「新建 Lot 并入库」。");
        return;
      }

      setPhase("posting");
      const idempotencyKey = `gr-${targetLotId}-${locationId}-${quantityGrams}-${qualityStatus}-${crypto.randomUUID()}`;
      const res = await fetch("/api/goods-receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "draft_and_post",
          idempotencyKey,
          notes: "入库过账",
          lines: [
            {
              greenBeanLotId: targetLotId,
              locationId,
              quantityGrams,
              qualityStatus,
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
        return;
      }

      setPhase("idle");
      router.push(`/inventory/green-lots/${targetLotId}`);
      router.refresh();
    } catch (err) {
      setPhase("idle");
      setError(
        err instanceof Error
          ? `网络中断：${err.message}。库存过账需联网确认后才算成功。`
          : "网络中断：库存过账需联网确认后才算成功。",
      );
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="mx-auto flex max-w-3xl flex-col gap-6"
      aria-busy={saving}
    >
      <div className="space-y-1">
        <h1 className="font-display text-3xl tracking-tight text-brand-ink">
          生豆入库
        </h1>
        <p className="text-sm text-muted-foreground">
          过账后写入库存流水并更新余额投影；已过账单据不可直接编辑，只能冲销。
        </p>
      </div>

      <section className="flex flex-col gap-4 border-b border-border pb-5">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={mode === "existing" ? "default" : "outline"}
            className="min-h-11"
            onClick={() => setMode("existing")}
            disabled={!lots.length || saving}
          >
            已有 Lot
          </Button>
          <Button
            type="button"
            variant={mode === "new_lot" ? "default" : "outline"}
            className="min-h-11"
            onClick={() => setMode("new_lot")}
            disabled={saving}
          >
            新建 Lot 并入库
          </Button>
        </div>

        {mode === "existing" ? (
          <Field label="生豆 Lot" htmlFor="lot-id">
            <NativeSelect
              id="lot-id"
              value={lotId}
              onChange={(e) => setLotId(e.target.value)}
              required
              disabled={saving}
            >
              {lots.map((lot) => (
                <option key={lot.id} value={lot.id}>
                  {lot.profileName} · {lot.supplierLotCode}
                </option>
              ))}
            </NativeSelect>
          </Field>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              id="supplier"
              label="供应商"
              value={supplierName}
              onChange={setSupplierName}
              required
              disabled={saving}
            />
            <TextField
              id="supplier-lot"
              label="供应商批次号"
              value={supplierLotCode}
              onChange={setSupplierLotCode}
              required
              disabled={saving}
            />
            <TextField
              id="profile"
              label="生豆档案名"
              value={profileName}
              onChange={setProfileName}
              required
              disabled={saving}
            />
            <TextField
              id="origin"
              label="产地国家"
              value={originCountry}
              onChange={setOriginCountry}
              required
              disabled={saving}
            />
            <TextField
              id="region"
              label="产区"
              value={region}
              onChange={setRegion}
              disabled={saving}
            />
            <TextField
              id="process"
              label="处理法"
              value={processMethod}
              onChange={setProcessMethod}
              disabled={saving}
            />
            <TextField
              id="variety"
              label="品种"
              value={variety}
              onChange={setVariety}
              disabled={saving}
            />
            <TextField
              id="moisture"
              label="水分 %（可空）"
              value={moisturePercent}
              onChange={setMoisturePercent}
              type="number"
              disabled={saving}
            />
          </div>
        )}
      </section>

      <section className="grid gap-3 border-b border-border pb-5 sm:grid-cols-3">
        <Field
          label="入库重量（kg）"
          htmlFor="qty-kg"
          hint={
            quantityGrams !== null
              ? `内部按整数克存储：${quantityGrams} g`
              : "内部按整数克存储"
          }
        >
          <Input
            id="qty-kg"
            type="number"
            min={0.001}
            step={0.001}
            value={quantityKg}
            onChange={(e) => setQuantityKg(e.target.value)}
            className="min-h-11 tabular-nums"
            required
            disabled={saving}
          />
        </Field>
        <Field label="仓位" htmlFor="location">
          <NativeSelect
            id="location"
            className="min-h-11"
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            required
            disabled={saving}
          >
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="初始质量状态" htmlFor="quality">
          <NativeSelect
            id="quality"
            className="min-h-11"
            value={qualityStatus}
            onChange={(e) =>
              setQualityStatus(e.target.value as "pending" | "released")
            }
            disabled={saving}
          >
            <option value="pending">待检</option>
            <option value="released">已放行</option>
          </NativeSelect>
        </Field>
      </section>

      {error ? (
        <FormAlert tone="danger" title="无法完成入库过账">
          {error}
        </FormAlert>
      ) : null}

      {saving ? (
        <FormAlert tone="info" title="正在处理">
          {phase === "creating_lot"
            ? "正在创建供应商 / 生豆档案 / Lot…"
            : "正在过账库存流水并更新余额投影，请勿重复提交。"}
        </FormAlert>
      ) : null}

      <Button
        type="submit"
        size="lg"
        className="min-h-11 gap-2"
        disabled={saving}
      >
        {saving ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {phase === "creating_lot" ? "创建 Lot 中…" : "过账中…"}
          </>
        ) : (
          <>
            确认入库{" "}
            <MetricValue size="sm" className="text-primary-foreground">
              {quantityKg || "—"} kg
            </MetricValue>
          </>
        )}
      </Button>
    </form>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  required,
  type = "text",
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  type?: string;
  disabled?: boolean;
}) {
  return (
    <Field label={label} htmlFor={id}>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        disabled={disabled}
        className={
          type === "number" ? "min-h-11 tabular-nums" : "min-h-11"
        }
      />
    </Field>
  );
}

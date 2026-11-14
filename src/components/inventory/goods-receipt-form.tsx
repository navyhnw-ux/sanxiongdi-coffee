"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { GreenLotListItem, Location } from "@/domain/catalog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MetricValue } from "@/components/ui/metric";
import { NativeSelect } from "@/components/ui/native-select";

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
  const [saving, setSaving] = useState(false);

  const quantityGrams = useMemo(() => {
    const kg = Number(quantityKg);
    if (!Number.isFinite(kg) || kg <= 0) return null;
    return Math.round(kg * 1000);
  }, [quantityKg]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (quantityGrams === null) {
      setError("请输入有效入库重量（kg）");
      return;
    }
    if (!locationId) {
      setError("请选择仓位");
      return;
    }

    setSaving(true);
    try {
      let targetLotId = lotId;
      if (mode === "new_lot") {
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
        if (!lotJson.ok) {
          setError(lotJson.error?.message ?? "创建 Lot 失败");
          setSaving(false);
          return;
        }
        targetLotId = lotJson.value.lot.id as string;
      }

      if (!targetLotId) {
        setError("请选择或创建 Lot");
        setSaving(false);
        return;
      }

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
      if (!json.ok) {
        setError(json.error?.message ?? "入库过账失败");
        setSaving(false);
        return;
      }

      setSaving(false);
      router.push(`/inventory/green-lots/${targetLotId}`);
      router.refresh();
    } catch (err) {
      setSaving(false);
      setError(err instanceof Error ? err.message : "网络错误");
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="mx-auto flex max-w-3xl flex-col gap-5"
    >
      <div className="space-y-1">
        <h1 className="font-display text-3xl tracking-tight text-brand-ink">
          生豆入库
        </h1>
        <p className="text-sm text-muted-foreground">
          过账后生成库存流水并更新余额投影；已过账单据不可直接编辑，只能冲销。
        </p>
      </div>

      <section className="flex flex-col gap-4 rounded-xl border border-border/80 bg-card/80 p-4">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={mode === "existing" ? "default" : "outline"}
            onClick={() => setMode("existing")}
            disabled={!lots.length}
          >
            已有 Lot
          </Button>
          <Button
            type="button"
            variant={mode === "new_lot" ? "default" : "outline"}
            onClick={() => setMode("new_lot")}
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
            />
            <TextField
              id="supplier-lot"
              label="供应商批次号"
              value={supplierLotCode}
              onChange={setSupplierLotCode}
              required
            />
            <TextField
              id="profile"
              label="生豆档案名"
              value={profileName}
              onChange={setProfileName}
              required
            />
            <TextField
              id="origin"
              label="产地国家"
              value={originCountry}
              onChange={setOriginCountry}
              required
            />
            <TextField
              id="region"
              label="产区"
              value={region}
              onChange={setRegion}
            />
            <TextField
              id="process"
              label="处理法"
              value={processMethod}
              onChange={setProcessMethod}
            />
            <TextField
              id="variety"
              label="品种"
              value={variety}
              onChange={setVariety}
            />
            <TextField
              id="moisture"
              label="水分 %（可空）"
              value={moisturePercent}
              onChange={setMoisturePercent}
              type="number"
            />
          </div>
        )}
      </section>

      <section className="grid gap-3 rounded-xl border border-border/80 bg-card/80 p-4 sm:grid-cols-3">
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
            className="tabular-nums"
            required
          />
        </Field>
        <Field label="仓位" htmlFor="location">
          <NativeSelect
            id="location"
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            required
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
            value={qualityStatus}
            onChange={(e) =>
              setQualityStatus(e.target.value as "pending" | "released")
            }
          >
            <option value="pending">待检</option>
            <option value="released">已放行</option>
          </NativeSelect>
        </Field>
      </section>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <Button
        type="submit"
        size="lg"
        className="min-h-11 gap-2"
        disabled={saving}
      >
        {saving ? (
          "过账中…"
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
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  type?: string;
}) {
  return (
    <Field label={label} htmlFor={id}>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        className={type === "number" ? "tabular-nums" : undefined}
      />
    </Field>
  );
}

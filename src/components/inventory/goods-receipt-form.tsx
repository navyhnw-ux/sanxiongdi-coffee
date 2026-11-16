"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2 } from "lucide-react";
import type { GreenLotListItem, Location } from "@/domain/catalog";
import { Button } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { MetricValue } from "@/components/ui/metric";
import { NativeSelect } from "@/components/ui/native-select";
import { Toolbar } from "@/components/ui/toolbar";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import { useStableIdempotencyKey } from "@/lib/idempotency-key";
import type { LabelOcrDraft } from "@/services/ai/types";

type Mode = "existing" | "new_lot";

export function GoodsReceiptForm({
  lots,
  locations,
}: {
  lots: GreenLotListItem[];
  locations: Location[];
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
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
  const [ocrInfo, setOcrInfo] = useState<string | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrDraftSource, setOcrDraftSource] = useState<
    LabelOcrDraft["source"] | null
  >(null);
  const [phase, setPhase] = useState<"idle" | "creating_lot" | "posting">(
    "idle",
  );
  const idempotencyKey = useStableIdempotencyKey("gr-ui");

  const saving = phase !== "idle" || ocrBusy;

  function applyOcrDraft(draft: LabelOcrDraft, warning?: string) {
    setMode("new_lot");
    if (draft.supplierName) setSupplierName(draft.supplierName);
    if (draft.supplierLotCode) setSupplierLotCode(draft.supplierLotCode);
    if (draft.profileName) setProfileName(draft.profileName);
    if (draft.originCountry) setOriginCountry(draft.originCountry);
    if (draft.region) setRegion(draft.region);
    if (draft.processMethod) setProcessMethod(draft.processMethod);
    if (draft.variety) setVariety(draft.variety);
    if (draft.moisturePercent != null) {
      setMoisturePercent(String(draft.moisturePercent));
    }
    setOcrDraftSource(draft.source);
    setOcrInfo(
      warning ??
        (draft.source === "demo"
          ? "已填入演示袋标草稿，请逐项核对后再确认入库。"
          : "已根据袋标识别回填草稿，请核对后再确认入库。"),
    );
    setError(null);
  }

  async function onPickLabelImage(file: File | null) {
    if (!file) return;
    setOcrBusy(true);
    setError(null);
    setOcrInfo(null);
    try {
      const body = new FormData();
      body.set("image", file);
      const res = await fetch("/api/ai/label-ocr", {
        method: "POST",
        body,
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(
          explainDomainError(json.error?.code, json.error?.message) ||
            explainHttpFailure(res.status),
        );
        return;
      }
      const draft = json.value as LabelOcrDraft;
      const warning =
        Array.isArray(json.warnings) && json.warnings[0]
          ? String(json.warnings[0])
          : undefined;
      applyOcrDraft(draft, warning);
    } catch (err) {
      setError(
        err instanceof Error
          ? `袋标识别中断：${err.message}`
          : "袋标识别中断，请重试或手工填写。",
      );
    } finally {
      setOcrBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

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
        setError("请选择已有批次，或切换到「新建批次并入库」。");
        return;
      }

      setPhase("posting");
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
      className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-5 md:px-6"
      aria-busy={saving}
    >
      <Toolbar
        title="生豆入库"
        description="过账后写入库存流水并更新余额投影；已过账单据不可直接编辑，只能冲销。"
      >
        {ocrDraftSource === "demo" ? <DemoBadge /> : null}
      </Toolbar>

      <section className="flex flex-col gap-3 border-b border-border pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">袋标拍照回填</p>
            <p className="text-xs text-muted-foreground">
              拍照或选图识别供应商批次号、产地、水分等；结果仅为可编辑草稿，确认后才入库。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              capture="environment"
              className="sr-only"
              onChange={(e) =>
                void onPickLabelImage(e.target.files?.[0] ?? null)
              }
            />
            <Button
              type="button"
              variant="outline"
              className="min-h-11 gap-2"
              disabled={saving}
              onClick={() => fileRef.current?.click()}
            >
              {ocrBusy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Camera className="size-4" aria-hidden />
              )}
              {ocrBusy ? "识别中…" : "拍照 / 选图识别"}
            </Button>
          </div>
        </div>
        {ocrInfo ? (
          <FormAlert
            tone={ocrDraftSource === "demo" ? "warning" : "info"}
            title={
              ocrDraftSource === "demo"
                ? "演示袋标草稿已回填"
                : "识别草稿已回填"
            }
          >
            {ocrInfo}
          </FormAlert>
        ) : null}
      </section>

      <section className="flex flex-col gap-4 border-b border-border pb-5">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={mode === "existing" ? "default" : "outline"}
            className="min-h-11"
            onClick={() => setMode("existing")}
            disabled={!lots.length || saving}
          >
            已有批次
          </Button>
          <Button
            type="button"
            variant={mode === "new_lot" ? "default" : "outline"}
            className="min-h-11"
            onClick={() => setMode("new_lot")}
            disabled={saving}
          >
            新建批次并入库
          </Button>
        </div>

        {mode === "existing" ? (
          <Field label="生豆批次" htmlFor="lot-id">
            <NativeSelect
              id="lot-id"
              className="min-h-11"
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

      {ocrBusy ? (
        <FormAlert tone="info" title="正在识别袋标">
          上传图片并解析字段中，请稍候…
        </FormAlert>
      ) : null}

      {phase !== "idle" ? (
        <FormAlert tone="info" title="正在处理">
          {phase === "creating_lot"
            ? "正在创建供应商、生豆档案与批次…"
            : "正在过账库存流水并更新余额投影，请勿重复提交。"}
        </FormAlert>
      ) : null}

      <Button
        type="submit"
        size="lg"
        className="min-h-11 gap-2 bg-primary text-text-on-primary hover:bg-primary-hover"
        disabled={saving}
      >
        {phase !== "idle" ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {phase === "creating_lot" ? "创建批次中…" : "过账中…"}
          </>
        ) : (
          <>
            确认入库{" "}
            <MetricValue size="sm" className="text-text-on-primary">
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

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { DemoBadge } from "@/components/ui/demo-badge";
import { DEMO_LABEL } from "@/data/demo";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";

type BatchOption = { id: string; batchCode: string };

export function NewExperimentForm({
  batches,
  initialControlId,
  initialTreatmentId,
}: {
  batches: BatchOption[];
  initialControlId?: string;
  initialTreatmentId?: string;
}) {
  const router = useRouter();
  const [code, setCode] = useState(`EXP-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}`);
  const [title, setTitle] = useState("");
  const [hypothesis, setHypothesis] = useState("");
  const [controlId, setControlId] = useState(
    initialControlId && batches.some((b) => b.id === initialControlId)
      ? initialControlId
      : (batches[0]?.id ?? ""),
  );
  const [treatmentId, setTreatmentId] = useState(
    initialTreatmentId && batches.some((b) => b.id === initialTreatmentId)
      ? initialTreatmentId
      : (batches[1]?.id ?? batches[0]?.id ?? ""),
  );
  const [varName, setVarName] = useState("charge_temp");
  const [controlValue, setControlValue] = useState("");
  const [treatmentValue, setTreatmentValue] = useState("");
  const [unit, setUnit] = useState("°C");
  const [confounder, setConfounder] = useState("");
  const [replicateId, setReplicateId] = useState("");
  const [markDemo, setMarkDemo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onCreate() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/experiments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          title,
          hypothesis: hypothesis || null,
          controlRoastBatchId: controlId,
          treatmentRoastBatchId: treatmentId,
          variables: [
            {
              name: varName,
              controlValue,
              treatmentValue,
              unit: unit || null,
            },
          ],
          isDemo: markDemo,
          replicateBatchIds: replicateId ? [replicateId] : [],
          confounders: confounder.trim()
            ? [{ name: confounder.trim(), notes: null }]
            : [],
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
      router.push(`/production/experiments/${json.value.experiment.id}`);
    } catch {
      setError(explainHttpFailure(500));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex max-w-xl flex-col gap-4">
      {error ? (
        <FormAlert tone="danger" title="无法创建实验">
          {error}
        </FormAlert>
      ) : null}

      {batches.length < 2 ? (
        <FormAlert tone="info" title="批次不足">
          受控实验需要对照与实验两个不同烘焙批次。
        </FormAlert>
      ) : null}

      <Field label="实验编号">
        <Input className="min-h-11" value={code} disabled={busy} onChange={(e) => setCode(e.target.value)} />
      </Field>
      <Field label="标题">
        <Input className="min-h-11" value={title} disabled={busy} onChange={(e) => setTitle(e.target.value)} placeholder="例如：提高入豆温 5°C" />
      </Field>
      <Field label="假设（可验证）">
        <Input className="min-h-11" value={hypothesis} disabled={busy} onChange={(e) => setHypothesis(e.target.value)} />
      </Field>
      <Field label="对照批次">
        <NativeSelect className="min-h-11" value={controlId} disabled={busy} onChange={(e) => setControlId(e.target.value)}>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>{b.batchCode}</option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="实验批次">
        <NativeSelect className="min-h-11" value={treatmentId} disabled={busy} onChange={(e) => setTreatmentId(e.target.value)}>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>{b.batchCode}</option>
          ))}
        </NativeSelect>
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="主变量名">
          <Input className="min-h-11" value={varName} disabled={busy} onChange={(e) => setVarName(e.target.value)} />
        </Field>
        <Field label="单位">
          <Input className="min-h-11" value={unit} disabled={busy} onChange={(e) => setUnit(e.target.value)} />
        </Field>
        <Field label="对照取值">
          <Input className="min-h-11" value={controlValue} disabled={busy} onChange={(e) => setControlValue(e.target.value)} />
        </Field>
        <Field label="实验取值">
          <Input className="min-h-11" value={treatmentValue} disabled={busy} onChange={(e) => setTreatmentValue(e.target.value)} />
        </Field>
      </div>

      <Field label="重复批次（可选）">
        <NativeSelect
          className="min-h-11"
          value={replicateId}
          disabled={busy}
          onChange={(e) => setReplicateId(e.target.value)}
        >
          <option value="">无</option>
          {batches
            .filter((b) => b.id !== controlId && b.id !== treatmentId)
            .map((b) => (
              <option key={b.id} value={b.id}>
                {b.batchCode}
              </option>
            ))}
        </NativeSelect>
      </Field>
      <Field label="已知混杂因素（可选）">
        <Input
          className="min-h-11"
          value={confounder}
          disabled={busy}
          onChange={(e) => setConfounder(e.target.value)}
          placeholder="例如：豆批次水分差异"
        />
      </Field>

      <label className="inline-flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={markDemo} disabled={busy} onChange={(e) => setMarkDemo(e.target.checked)} />
        标记为{DEMO_LABEL}
      </label>
      {markDemo ? (
        <div className="flex items-start gap-2 text-sm text-text-secondary">
          <DemoBadge />
          <span>一次只改一个主变量；结果须杯测验证，不输出自动控制建议。</span>
        </div>
      ) : null}

      <Button type="button" className="min-h-11 w-fit" disabled={busy || batches.length < 2} onClick={() => void onCreate()}>
        {busy ? <Loader2 className="animate-spin" /> : null}
        创建受控实验
      </Button>
    </div>
  );
}

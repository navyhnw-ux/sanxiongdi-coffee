"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { DEMO_LABEL } from "@/data/demo";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import { QUALITY_STATUS_LABEL } from "./cupping-labels";
import type { QualityStatus } from "@/domain/types";

type LotOption = {
  id: string;
  lotCode: string;
  roastBatchId: string;
  roastBatchCode: string;
  qualityStatus: QualityStatus;
  onHandGrams: number;
};

type TemplateOption = {
  id: string;
  templateName: string;
  versionLabel: string;
  isDemo: boolean;
};

export function NewCuppingForm({
  lots,
  templates,
}: {
  lots: LotOption[];
  templates: TemplateOption[];
}) {
  const router = useRouter();
  const [roastedLotId, setRoastedLotId] = useState(lots[0]?.id ?? "");
  const [templateVersionId, setTemplateVersionId] = useState(
    templates[0]?.id ?? "",
  );
  const [cupperName, setCupperName] = useState("");
  const [markDemo, setMarkDemo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onCreate() {
    if (!roastedLotId) {
      setError("请先完成烘焙并生成熟豆批次，再创建杯测。");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/cupping-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roastedLotId,
          templateVersionId: templateVersionId || undefined,
          cupperName: cupperName || undefined,
          isDemo: markDemo,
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
      router.push(`/production/cupping/${json.value.id}`);
    } catch {
      setError(explainHttpFailure(500));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex max-w-xl flex-col gap-4">
      {error ? (
        <FormAlert tone="danger" title="无法创建杯测">
          {error}
        </FormAlert>
      ) : null}

      {lots.length === 0 ? (
        <FormAlert tone="info" title="暂无熟豆批次">
          请先完成烘焙（录入下豆重量并结束批次）以生成待检熟豆 Lot，再回来创建杯测。
        </FormAlert>
      ) : null}

      <Field label="熟豆批次">
        <NativeSelect
          className="min-h-11"
          value={roastedLotId}
          disabled={busy || lots.length === 0}
          onChange={(e) => setRoastedLotId(e.target.value)}
        >
          {lots.map((lot) => (
            <option key={lot.id} value={lot.id}>
              {lot.lotCode} · {lot.roastBatchCode} ·{" "}
              {QUALITY_STATUS_LABEL[lot.qualityStatus]}
            </option>
          ))}
        </NativeSelect>
      </Field>

      <Field label="评分模板版本">
        <NativeSelect
          className="min-h-11"
          value={templateVersionId}
          disabled={busy || templates.length === 0}
          onChange={(e) => setTemplateVersionId(e.target.value)}
        >
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.templateName} @{t.versionLabel}
              {t.isDemo ? `（${DEMO_LABEL}）` : ""}
            </option>
          ))}
        </NativeSelect>
      </Field>

      <Field label="评分者（可选）">
        <Input
          className="min-h-11"
          value={cupperName}
          disabled={busy}
          onChange={(e) => setCupperName(e.target.value)}
        />
      </Field>

      <label className="inline-flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={markDemo}
          disabled={busy}
          onChange={(e) => setMarkDemo(e.target.checked)}
        />
        标记为{DEMO_LABEL}
      </label>

      {markDemo ? (
        <Badge
          variant="outline"
          className="w-fit border-warning/40 bg-warning/15 text-warning-foreground"
        >
          {DEMO_LABEL}会话不会冒充正式质检放行记录的业务口径说明：仍会写入本地库，但界面持续标注。
        </Badge>
      ) : null}

      <Button
        type="button"
        className="min-h-11 w-fit"
        disabled={busy || lots.length === 0}
        onClick={() => void onCreate()}
      >
        {busy ? <Loader2 className="animate-spin" /> : null}
        创建杯测草稿
      </Button>
    </div>
  );
}

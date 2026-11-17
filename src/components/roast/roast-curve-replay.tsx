"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CurveChart } from "@/components/curve/curve-chart";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { describeDevelopment, describeLoss } from "@/domain/efficiency";
import type { CurveReplay } from "@/lib/load-efficiency";
import { cn } from "@/lib/utils";

function lastFiniteRor(curve: CurveReplay) {
  for (let i = curve.rorPoints.length - 1; i >= 0; i -= 1) {
    const point = curve.rorPoints[i];
    if (point && point.valueCPerMin != null && Number.isFinite(point.valueCPerMin)) {
      return point.valueCPerMin;
    }
  }
  return null;
}

export function RoastCurveReplay({
  batchId,
  actualInputGrams,
  dropOutputGrams,
  outputMeasurePoint,
  curve,
  peers,
}: {
  batchId: string;
  actualInputGrams: number | null;
  dropOutputGrams: number | null;
  outputMeasurePoint: string | null;
  curve: CurveReplay | null;
  peers: Array<{ id: string; batchCode: string }>;
}) {
  const [peerId, setPeerId] = useState("");
  const loss = describeLoss({
    actualInputGrams,
    dropOutputGrams,
    outputMeasurePoint,
  });
  const development = describeDevelopment({
    curveEvents: curve?.events ?? null,
    curvePhase: curve?.phase ?? null,
  });
  const last = curve?.samples[curve.samples.length - 1];
  const ror = useMemo(() => (curve ? lastFiniteRor(curve) : null), [curve]);
  const compareHref = peerId
    ? `/production/compare?ids=${encodeURIComponent(batchId)},${encodeURIComponent(peerId)}`
    : null;

  return (
    <section className="flex flex-col gap-3 border border-border p-3 md:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-foreground">曲线与读数</h2>
        {curve?.isDemo ? <DemoBadge /> : null}
      </div>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div>
          <dt className="text-xs text-text-secondary">豆温</dt>
          <dd className="font-num text-xl tabular-nums">
            {last?.btC == null ? "—" : `${last.btC.toFixed(1)} °C`}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-text-secondary">风温</dt>
          <dd className="font-num text-xl tabular-nums">
            {last?.etC == null ? "—" : `${last.etC.toFixed(1)} °C`}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-text-secondary">RoR</dt>
          <dd className="font-num text-xl tabular-nums">
            {ror == null ? "—" : `${ror.toFixed(1)} °C/min`}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-text-secondary">失重率</dt>
          <dd className="font-num text-xl tabular-nums">
            {loss.available ? `${loss.percent.toFixed(1)}%` : "—"}
          </dd>
        </div>
      </dl>
      <p className="text-xs text-text-secondary">
        {loss.available
          ? loss.note
          : loss.reason}
        {" "}
        {development.available
          ? `发展时间比例 ${development.percent.toFixed(1)}%（${development.algorithmVersion}）。${development.note}`
          : development.reason}
      </p>

      {curve && curve.samples.length > 0 ? (
        <CurveChart
          samples={curve.samples}
          rorPoints={curve.rorPoints}
          events={curve.events}
          showBt
          showEt
          showRor
        />
      ) : (
        <EmptyState
          title="没有可靠曲线"
          description="只能回放已导入的 Artisan / Cropster 文件，或已经由设备采集写入的曲线。没有这些来源时，不能模拟实时，也不能手填温度点。"
          action={
            <Link
              href={`/production/roasts/${batchId}/curve`}
              className={cn(buttonVariants({ size: "lg" }), "mt-2 min-h-11")}
            >
              去导入曲线
            </Link>
          }
        />
      )}

      <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <label className="grid gap-1 text-sm">
          <span className="text-text-secondary">与历史批次比较</span>
          <NativeSelect value={peerId} onChange={(event) => setPeerId(event.target.value)}>
            <option value="">选择另一批次</option>
            {peers.map((peer) => (
              <option key={peer.id} value={peer.id}>
                {peer.batchCode}
              </option>
            ))}
          </NativeSelect>
        </label>
        {compareHref ? (
          <Link
            href={compareHref}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11")}
          >
            打开曲线叠加
          </Link>
        ) : (
          <button
            type="button"
            disabled
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11")}
          >
            打开曲线叠加
          </button>
        )}
      </div>
      <ul className="list-disc space-y-1 pl-5 text-xs text-text-secondary">
        <li>机台控制不可用。本应用不向烘豆机下发指令。</li>
        <li>没有独立参考曲线库。比较只叠加另一条已有曲线，缺文件就为空。</li>
        <li>墙上时钟的转黄、一爆、下豆写入台账事件，不改曲线，也不计算 RoR。</li>
      </ul>
    </section>
  );
}

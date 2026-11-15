"use client";

import Link from "next/link";
import { DemoBadge } from "@/components/ui/demo-badge";
import { StatusChip } from "@/components/ui/status-chip";
import { cn } from "@/lib/utils";
import type { FlowStageNode } from "@/data/production-flow-demo";

const TODAY = [
  { label: "今日烘焙批次", value: "3", unit: "炉", tone: "warn" as const },
  { label: "待杯测批次", value: "1", unit: "场", tone: "warn" as const },
  { label: "待放行重量", value: "96", unit: "kg", tone: "pass" as const },
  { label: "异常隔离重量", value: "24", unit: "kg", tone: "hold" as const },
];

function OverviewEmpty() {
  return (
    <aside
      className="flex h-full flex-col border-l border-border bg-bg-elevated p-5"
      data-testid="flow-detail-overview"
    >
      <p className="font-display text-[28px] font-light tracking-tight text-foreground">
        今日概览
      </p>
      <p className="mt-1 text-sm text-text-secondary">
        点选节点下钻详情；未选中时看当日主指标。
      </p>
      <div className="mt-3">
        <DemoBadge />
      </div>
      <div className="mt-5 space-y-3">
        {TODAY.map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-border bg-background px-4 py-4 shadow-[0_8px_24px_rgb(36_30_25/0.04)]"
          >
            <p className="text-xs text-text-tertiary">{item.label}</p>
            <p className="mt-1 flex items-baseline gap-1.5">
              <span className="font-num text-4xl tabular-nums text-foreground">
                {item.value}
              </span>
              <span className="text-xs text-text-tertiary">{item.unit}</span>
            </p>
            <div className="mt-2">
              <StatusChip
                label={
                  item.tone === "hold"
                    ? "异常"
                    : item.tone === "warn"
                      ? "待处理"
                      : "正常"
                }
                tone={item.tone}
              />
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
}

export function FlowDetailPanel({
  stage,
  onClose,
}: {
  stage: FlowStageNode | null;
  onClose: () => void;
}) {
  if (!stage) return <OverviewEmpty />;

  return (
    <aside
      className="flex h-full flex-col gap-4 overflow-y-auto border-l border-border bg-bg-elevated p-5"
      data-testid="flow-detail-panel"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          {stage.isProblemSource ? (
            <p className="text-xs font-semibold text-status-hold">问题源头</p>
          ) : null}
          <h2 className="font-display text-[26px] font-light tracking-tight text-foreground">
            {stage.label}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 shrink-0 rounded-lg border border-border px-3 text-sm text-text-secondary hover:bg-bg-subtle"
        >
          收起
        </button>
      </div>
      <DemoBadge />

      {/* 1 当前状态 */}
      <section>
        <h3 className="text-xs font-medium text-text-tertiary">当前状态</h3>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <StatusChip
            label={stage.statusLabel}
            tone={
              stage.status === "hold"
                ? "hold"
                : stage.status === "warn"
                  ? "warn"
                  : stage.status === "pass"
                    ? "pass"
                    : "idle"
            }
          />
          {stage.pending > 0 ? (
            <span className="text-sm text-text-secondary">
              待办 {stage.pending}
            </span>
          ) : null}
        </div>
        {stage.exceptionLine ? (
          <p className="mt-2 text-sm text-status-hold">{stage.exceptionLine}</p>
        ) : (
          <p className="mt-2 text-sm text-text-secondary">{stage.summary}</p>
        )}
      </section>

      {/* 2 核心指标 */}
      <section className="rounded-xl border border-border bg-background px-4 py-4">
        <h3 className="text-xs font-medium text-text-tertiary">
          {stage.metricLabel}
        </h3>
        <p className="font-num mt-1 text-5xl tabular-nums text-foreground">
          {stage.metricValue}
        </p>
      </section>

      {/* 3 相关批次 */}
      <section>
        <h3 className="text-xs font-medium text-text-tertiary">相关批次</h3>
        <ul className="mt-2 space-y-2">
          {stage.relatedLots.map((lot) => (
            <li
              key={lot.code}
              className={cn(
                "rounded-lg border px-3 py-2",
                lot.hold
                  ? "border-status-hold/40 bg-status-hold-bg/40"
                  : "border-border bg-background",
              )}
            >
              <p className="font-mono-id text-sm tabular-nums">{lot.code}</p>
              <p className="mt-0.5 text-xs text-text-secondary">{lot.note}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* 4 快捷操作 */}
      <div className="mt-auto pt-2">
        <Link
          href={stage.href}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-text-on-primary hover:bg-primary-hover"
        >
          打开对应页面
        </Link>
      </div>
    </aside>
  );
}

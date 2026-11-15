"use client";

import Link from "next/link";
import { DemoBadge } from "@/components/ui/demo-badge";
import { cn } from "@/lib/utils";
import type { FlowStageNode } from "@/data/production-flow-demo";

export function FlowDetailPanel({
  stage,
  onClose,
}: {
  stage: FlowStageNode | null;
  onClose: () => void;
}) {
  if (!stage) {
    return (
      <aside className="flex h-full flex-col border-l border-border bg-bg-elevated/80 p-5 backdrop-blur-sm">
        <p className="font-display text-2xl font-light tracking-tight text-foreground">
          节点详情
        </p>
        <p className="mt-2 text-sm text-text-secondary">
          点选流程图上的节点，查看数量、合格率与相关批次。
        </p>
      </aside>
    );
  }

  return (
    <aside
      className="flex h-full flex-col border-l border-border bg-bg-elevated p-5 shadow-[-12px_0_32px_rgb(36_30_25/0.05)]"
      data-testid="flow-detail-panel"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {stage.isProblemSource ? (
            <p className="text-[11px] font-semibold uppercase tracking-wide text-status-hold">
              问题源头
            </p>
          ) : null}
          <h2 className="font-display text-[28px] font-light leading-tight tracking-tight text-foreground">
            {stage.label}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 shrink-0 rounded-md border border-border px-3 text-sm text-text-secondary hover:bg-bg-subtle"
        >
          收起
        </button>
      </div>

      <div className="mt-2">
        <DemoBadge />
      </div>

      <div className="mt-6 rounded-md border border-border bg-background px-4 py-5 shadow-[0_12px_40px_rgb(36_30_25/0.06)]">
        <p className="text-xs text-text-tertiary">{stage.metricLabel}</p>
        <p className="font-mono mt-1 text-5xl font-medium tabular-nums leading-none text-foreground">
          {stage.metricValue}
        </p>
        <div className="mt-4 h-1 w-full overflow-hidden rounded-full bg-bg-subtle">
          <div
            className={cn(
              "h-full",
              stage.status === "hold"
                ? "bg-status-hold"
                : stage.status === "warn"
                  ? "bg-accent-orange-bar"
                  : "bg-status-pass",
            )}
            style={{
              width:
                stage.status === "pass"
                  ? "88%"
                  : stage.status === "warn"
                    ? "55%"
                    : "28%",
            }}
          />
        </div>
      </div>

      <p className="mt-5 text-sm leading-relaxed text-text-secondary">
        {stage.summary}
      </p>

      <ul className="mt-4 space-y-2">
        {stage.relatedLots.map((lot) => (
          <li
            key={lot.code}
            className={cn(
              "rounded-md border px-3 py-2",
              lot.hold
                ? "border-status-hold/40 bg-status-hold-bg/40"
                : "border-border bg-background",
            )}
          >
            <p className="font-mono text-sm tabular-nums text-foreground">
              {lot.code}
            </p>
            <p className="mt-0.5 text-xs text-text-secondary">{lot.note}</p>
          </li>
        ))}
      </ul>

      <div className="mt-auto pt-6">
        <Link
          href={stage.href}
          className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-text-on-primary hover:bg-primary-hover"
        >
          打开对应页面
        </Link>
      </div>
    </aside>
  );
}

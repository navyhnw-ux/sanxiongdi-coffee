import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** 超大主数字 + 可选小数 / 单位（FlowGrid 气质） */
export function MetricBlock({
  label,
  value,
  fraction,
  unit,
  delta,
  deltaTone = "pass",
  icon,
  className,
}: {
  label: string;
  value: string;
  fraction?: string;
  unit?: string;
  delta?: string;
  deltaTone?: "pass" | "hold" | "warn" | "neutral";
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-bg-elevated p-4 shadow-[0_8px_24px_rgb(36_30_25/0.04)]",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-text-tertiary">{label}</p>
        {icon ? (
          <span className="text-brand-brown opacity-70" aria-hidden>
            {icon}
          </span>
        ) : null}
      </div>
      <p className="mt-2 flex items-baseline gap-0.5">
        <span className="font-num text-4xl tabular-nums leading-none text-foreground md:text-5xl">
          {value}
        </span>
        {fraction ? (
          <span className="font-num text-lg tabular-nums text-text-tertiary">
            .{fraction}
          </span>
        ) : null}
        {unit ? (
          <span className="ml-1 text-sm text-text-tertiary">{unit}</span>
        ) : null}
      </p>
      {delta ? (
        <span
          className={cn(
            "mt-3 inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
            deltaTone === "pass" && "bg-status-pass-bg text-status-pass",
            deltaTone === "hold" && "bg-status-hold-bg text-status-hold",
            deltaTone === "warn" && "bg-accent-orange-bg text-accent-orange",
            deltaTone === "neutral" && "bg-bg-subtle text-text-secondary",
          )}
        >
          {delta}
        </span>
      ) : null}
    </div>
  );
}

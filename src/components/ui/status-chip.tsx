import { cn } from "@/lib/utils";

export type StatusTone = "hold" | "warn" | "pass" | "neutral";

const toneClass: Record<StatusTone, string> = {
  hold: "bg-status-hold-bg text-status-hold",
  warn: "border border-status-warn/30 bg-status-warn-bg text-status-warn",
  pass: "bg-status-pass-bg text-status-pass",
  neutral: "bg-bg-subtle text-text-secondary",
};

export function StatusChip({
  label,
  tone = "neutral",
  className,
}: {
  label: string;
  tone?: StatusTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded px-2 text-xs font-medium",
        toneClass[tone],
        className,
      )}
    >
      {label}
    </span>
  );
}

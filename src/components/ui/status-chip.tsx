import { cn } from "@/lib/utils";

export type StatusTone = "hold" | "warn" | "pass" | "neutral" | "idle";

const toneClass: Record<StatusTone, string> = {
  hold: "bg-status-hold-bg text-status-hold",
  warn: "bg-accent-orange-bg text-accent-orange",
  pass: "bg-status-pass-bg text-status-pass",
  neutral: "bg-bg-subtle text-text-secondary",
  idle: "bg-status-idle-bg text-status-idle",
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
        "inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium",
        toneClass[tone],
        className,
      )}
    >
      {label}
    </span>
  );
}

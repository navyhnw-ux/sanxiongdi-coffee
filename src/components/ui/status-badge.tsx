import { StatusChip, type StatusTone } from "@/components/ui/status-chip";

export type QualityTone = "ok" | "warning" | "danger" | "neutral";

export function qualityToneFromLabel(label: string): QualityTone {
  if (label.includes("隔离") || label.includes("不合格")) return "danger";
  if (label.includes("待") || label.includes("部分")) return "warning";
  if (label.includes("可用") || label.includes("放行") || label.includes("合格")) {
    return "ok";
  }
  return "neutral";
}

function toChipTone(tone: QualityTone): StatusTone {
  if (tone === "ok") return "pass";
  if (tone === "warning") return "warn";
  if (tone === "danger") return "hold";
  return "neutral";
}

export function StatusBadge({
  label,
  tone,
  className,
}: {
  label: string;
  tone?: QualityTone;
  className?: string;
}) {
  const resolved = tone ?? qualityToneFromLabel(label);
  return (
    <StatusChip
      label={label}
      tone={toChipTone(resolved)}
      className={className}
    />
  );
}

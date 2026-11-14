import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type QualityTone = "ok" | "warning" | "danger" | "neutral";

export function qualityToneFromLabel(label: string): QualityTone {
  if (label.includes("隔离") || label.includes("不合格")) return "danger";
  if (label.includes("待") || label.includes("部分")) return "warning";
  if (label.includes("可用") || label.includes("放行") || label.includes("合格")) {
    return "ok";
  }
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
    <Badge
      variant="outline"
      className={cn(
        resolved === "ok" &&
          "border-status-ok/35 bg-status-ok/10 text-status-ok",
        resolved === "warning" &&
          "border-status-warning/40 bg-status-warning/15 text-warning-foreground",
        resolved === "danger" &&
          "border-status-danger/35 bg-status-danger/10 text-status-danger",
        resolved === "neutral" && "border-border bg-muted text-foreground",
        className,
      )}
    >
      {label}
    </Badge>
  );
}

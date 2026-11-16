import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/utils";

export function FormAlert({
  tone = "danger",
  title,
  children,
  className,
}: {
  tone?: "danger" | "warning" | "ok" | "info";
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const Icon =
    tone === "ok" ? CheckCircle2 : tone === "info" ? Info : AlertTriangle;

  return (
    <div
      role="alert"
      className={cn(
        "flex gap-3 rounded-lg border px-3 py-3 text-sm",
        tone === "danger" &&
          "border-status-danger/30 bg-status-danger/10 text-status-danger",
        tone === "warning" &&
          "border-status-warning/40 bg-status-warning/15 text-warning-foreground",
        tone === "ok" &&
          "border-status-ok/30 bg-status-ok/10 text-status-ok",
        tone === "info" && "border-border bg-bg-subtle text-foreground",
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 space-y-1">
        {title ? <p className="font-medium">{title}</p> : null}
        <div className="text-foreground/90">{children}</div>
      </div>
    </div>
  );
}

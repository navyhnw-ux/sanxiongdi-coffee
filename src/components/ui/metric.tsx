import { cn } from "@/lib/utils";

/** 数据密集数字：等宽数字 + 前景对比度 token */
export function MetricValue({
  children,
  className,
  size = "md",
}: {
  children: React.ReactNode;
  className?: string;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  return (
    <span
      className={cn(
        "tabular-nums text-foreground",
        size === "sm" && "text-sm font-medium",
        size === "md" && "text-base font-medium",
        size === "lg" && "font-display text-3xl font-bold tracking-tight",
        size === "xl" && "font-display text-4xl font-bold tracking-tight",
        className,
      )}
    >
      {children}
    </span>
  );
}

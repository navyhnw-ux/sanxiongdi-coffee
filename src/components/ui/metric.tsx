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
        "font-num tabular-nums text-foreground",
        size === "sm" && "text-sm font-medium",
        size === "md" && "text-base font-medium",
        size === "lg" && "text-[28px] font-medium tracking-tight",
        size === "xl" && "text-[32px] font-medium tracking-tight",
        className,
      )}
    >
      {children}
    </span>
  );
}

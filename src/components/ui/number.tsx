import { cn } from "@/lib/utils";

/** Tabular numeric display — do not shadow global Number. */
export function Num({
  children,
  className,
  size = "md",
}: {
  children: React.ReactNode;
  className?: string;
  size?: "sm" | "md" | "lg" | "xl" | "metric";
}) {
  return (
    <span
      className={cn(
        "font-num tabular-nums",
        size === "sm" && "text-xs",
        size === "md" && "text-sm",
        size === "lg" && "text-base",
        size === "xl" && "text-[28px] font-medium leading-none",
        size === "metric" &&
          "text-[36px] font-medium leading-none md:text-[32px] lg:text-[40px]",
        className,
      )}
    >
      {children}
    </span>
  );
}


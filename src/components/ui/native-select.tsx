import * as React from "react";
import { cn } from "@/lib/utils";

/** Token 化原生 select，用于简单表单；复杂选择器用 components/ui/select。 */
function NativeSelect({
  className,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        "box-border flex h-11 w-full appearance-none rounded-lg border border-input bg-background px-3 text-sm leading-none text-foreground outline-none transition-colors",
        "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export { NativeSelect };

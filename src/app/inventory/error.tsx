"use client";

import { useEffect } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function InventoryError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[inventory]", error);
  }, [error]);

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-4">
      <h1 className="text-[22px] font-semibold text-foreground">生豆库存</h1>
      <div
        className="border border-status-hold/40 bg-status-hold-bg/40 px-4 py-3 text-sm text-status-hold"
        role="alert"
      >
        {error.message?.trim() || "无法加载生豆库存，请稍后重试。"}
      </div>
      <button
        type="button"
        onClick={reset}
        className={cn(
          buttonVariants({ variant: "outline", size: "lg" }),
          "min-h-11 w-fit",
        )}
      >
        重试
      </button>
    </div>
  );
}

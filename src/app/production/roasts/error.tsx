"use client";

import { useEffect } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function RoastsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[roasts]", error);
  }, [error]);

  const message =
    error.message?.trim() ||
    "无法加载烘焙批次。请检查网络或稍后重试；这不是空列表。";

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-4">
      <h1 className="text-[22px] font-semibold text-foreground">烘焙批次</h1>
      <div
        className="border border-status-hold/40 bg-status-hold-bg/40 px-4 py-3 text-sm text-status-hold"
        role="alert"
      >
        {message}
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

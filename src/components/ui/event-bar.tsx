"use client";

import { cn } from "@/lib/utils";

export type EventBarItem = {
  id: string;
  label: string;
  disabled?: boolean;
  active?: boolean;
};

export function EventBar({
  items,
  onSelect,
  className,
}: {
  items: EventBarItem[];
  onSelect?: (id: string) => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        className,
      )}
      role="toolbar"
      aria-label="烘焙事件"
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          disabled={item.disabled}
          onClick={() => onSelect?.(item.id)}
          className={cn(
            "inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border px-4 text-sm font-medium transition-colors",
            item.active
              ? "border-primary bg-primary text-text-on-primary"
              : "border-border bg-bg-elevated text-foreground hover:bg-bg-subtle",
            item.disabled && "opacity-50",
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

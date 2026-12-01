"use client";

import { FLOW_VIEWS, type FlowCanvasView } from "@/components/flow/flow-view";
import { cn } from "@/lib/utils";

export function FlowViewSwitch({
  view,
  onChange,
}: {
  view: FlowCanvasView;
  onChange: (view: FlowCanvasView) => void;
}) {
  return (
    <div
      className="hidden items-center gap-0.5 rounded-full border border-border bg-bg-subtle p-0.5 md:inline-flex"
      role="tablist"
      aria-label="流程视图"
      data-testid="flow-view-switch"
    >
      {FLOW_VIEWS.map((item) => {
        const selected = view === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={selected}
            data-testid={`flow-view-${item.id}`}
            onClick={() => onChange(item.id)}
            className={cn(
              "min-h-11 rounded-full px-3 text-sm",
              selected
                ? "bg-primary font-medium text-text-on-primary"
                : "text-text-secondary hover:bg-bg-elevated",
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

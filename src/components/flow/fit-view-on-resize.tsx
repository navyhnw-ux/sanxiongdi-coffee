"use client";

import { useEffect, useRef } from "react";
import { useReactFlow } from "@xyflow/react";

/** 仅首次进入与容器尺寸变化时 fitView；选中节点不触发 */
export function FitViewOnResize() {
  const { fitView } = useReactFlow();
  const primed = useRef(false);

  useEffect(() => {
    const run = () =>
      fitView({
        padding: 0.12,
        minZoom: 0.75,
        maxZoom: 1.05,
        duration: primed.current ? 120 : 0,
      });
    const id = requestAnimationFrame(() => {
      run();
      primed.current = true;
    });
    return () => cancelAnimationFrame(id);
  }, [fitView]);

  useEffect(() => {
    const el = document.querySelector(
      '[data-testid="flow-canvas"]',
    ) as HTMLElement | null;
    if (!el || typeof ResizeObserver === "undefined") return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const ro = new ResizeObserver(() => {
      clearTimeout(t);
      t = setTimeout(() => {
        fitView({
          padding: 0.12,
          minZoom: 0.75,
          maxZoom: 1.05,
          duration: 120,
        });
      }, 100);
    });
    ro.observe(el);
    return () => {
      clearTimeout(t);
      ro.disconnect();
    };
  }, [fitView]);

  return null;
}

export function FitViewButton() {
  const { fitView } = useReactFlow();
  return (
    <button
      type="button"
      data-testid="fit-view-btn"
      onClick={() =>
        fitView({ padding: 0.12, minZoom: 0.75, maxZoom: 1.05, duration: 200 })
      }
      className="absolute bottom-3 left-3 z-10 min-h-11 rounded-lg border border-border bg-bg-elevated px-3 text-xs font-medium text-text-secondary shadow-sm hover:bg-bg-subtle"
    >
      适应画布
    </button>
  );
}

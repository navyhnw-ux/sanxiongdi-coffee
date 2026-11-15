"use client";

import { useEffect } from "react";
import { useReactFlow, type Edge, type Node } from "@xyflow/react";

/** 初次与容器尺寸变化时 fitView，带 padding，避免裁切与过度缩小 */
export function FitViewOnResize({
  nodes,
  edges,
}: {
  nodes: Node[];
  edges: Edge[];
}) {
  const { fitView } = useReactFlow();

  useEffect(() => {
    const run = () => {
      fitView({
        padding: 0.1,
        includeHiddenNodes: false,
        minZoom: 0.85,
        maxZoom: 1.05,
        duration: 0,
      });
    };
    const id = requestAnimationFrame(run);
    const id2 = requestAnimationFrame(() => requestAnimationFrame(run));
    return () => {
      cancelAnimationFrame(id);
      cancelAnimationFrame(id2);
    };
  }, [fitView, nodes, edges]);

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
          padding: 0.1,
          minZoom: 0.85,
          maxZoom: 1.05,
          duration: 120,
        });
      }, 80);
    });
    ro.observe(el);
    return () => {
      clearTimeout(t);
      ro.disconnect();
    };
  }, [fitView]);

  return null;
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  type EdgeTypes,
  type Node,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { DemoBadge } from "@/components/ui/demo-badge";
import {
  FitViewButton,
  FitViewOnResize,
} from "@/components/flow/fit-view-on-resize";
import { FlowDetailPanel } from "@/components/flow/flow-detail-panel";
import { FlowMetricEdge, type MetricRfEdge } from "@/components/flow/flow-metric-edge";
import { FlowMobileSteps } from "@/components/flow/flow-mobile-steps";
import { FlowStageNode, type StageRfNode } from "@/components/flow/flow-stage-node";
import { FlowTimeline } from "@/components/flow/flow-timeline";
import {
  buildHoldBypassPath,
  buildReleaseHoldBypassPath,
  getNodeRects,
  layoutProductionFlow,
} from "@/components/flow/layout-with-dagre";
import { RoasterIsometric } from "@/components/flow/roaster-isometric";
import {
  FLOW_EDGES,
  FLOW_HOLD_PATH,
  FLOW_STAGES,
  FLOW_TIMELINE,
  getFlowStage,
  type FlowStageId,
} from "@/data/production-flow-demo";
import { cn } from "@/lib/utils";

const nodeTypes = { stage: FlowStageNode } satisfies NodeTypes;
const edgeTypes = { metric: FlowMetricEdge } satisfies EdgeTypes;

const EDGE_HANDLES: Record<
  string,
  {
    sourceHandle?: string;
    targetHandle?: string;
    labelPosition?: number;
    labelOffsetY?: number;
  }
> = {
  "e-intake-qc": {
    sourceHandle: "right",
    targetHandle: "left",
    labelPosition: 0.5,
  },
  "e-qc-plan": {
    sourceHandle: "bottom",
    targetHandle: "top",
    labelOffsetY: 10,
  },
  "e-plan-roast": { sourceHandle: "right", targetHandle: "left" },
  "e-roast-cupping": { sourceHandle: "right", targetHandle: "left" },
  "e-cupping-release": { sourceHandle: "right", targetHandle: "left" },
  "e-release-roasted": {
    sourceHandle: "bottom",
    targetHandle: "top",
    labelOffsetY: 8,
  },
  "e-roasted-ship": { sourceHandle: "right", targetHandle: "left" },
  "e-qc-quarantine": {
    sourceHandle: "bottom",
    targetHandle: "top",
    labelOffsetY: -10,
  },
  "e-cupping-roast": {
    sourceHandle: "bottom",
    targetHandle: "bottom-tgt",
    labelOffsetY: 18,
    labelPosition: 0.45,
  },
  "e-release-quarantine": {
    sourceHandle: "bottom",
    targetHandle: "top",
    labelOffsetY: -8,
    labelPosition: 0.4,
  },
};

function buildGraph(selectedId: string | null) {
  const holdSet = new Set<FlowStageId>(FLOW_HOLD_PATH);
  const showHold = selectedId
    ? holdSet.has(selectedId as FlowStageId) ||
      getFlowStage(selectedId)?.isHoldPath === true
    : false;

  const rawNodes: StageRfNode[] = FLOW_STAGES.map((stage) => ({
    id: stage.id,
    type: "stage",
    position: { x: 0, y: 0 },
    data: {
      ...stage,
      isHoldPath: showHold ? stage.isHoldPath : false,
      isProblemSource: showHold ? stage.isProblemSource : false,
    },
  }));

  const laidOut = layoutProductionFlow(rawNodes);
  const rects = getNodeRects(laidOut);
  const qc = rects.find((r) => r.id === "qc");
  const quarantine = rects.find((r) => r.id === "quarantine");
  const intake = rects.find((r) => r.id === "intake");
  const release = rects.find((r) => r.id === "release");

  // 隔离红线始终走绕行路径，避免穿过烘焙等节点
  let holdBypass: { x: number; y: number }[] | undefined;
  if (qc && quarantine) {
    holdBypass = buildHoldBypassPath(qc, quarantine, rects);
  }

  let releaseHoldBypass: { x: number; y: number }[] | undefined;
  if (release && quarantine) {
    releaseHoldBypass = buildReleaseHoldBypassPath(release, quarantine, rects);
  }

  // 问题源头→质检 也可走 bypass 下缘，避免穿过排产卡
  let intakeQcBypass: { x: number; y: number }[] | undefined;
  if (showHold && intake && qc) {
    const midY = intake.y + intake.h + 40;
    intakeQcBypass = [
      { x: intake.x + intake.w, y: intake.y + intake.h / 2 },
      { x: intake.x + intake.w + 28, y: intake.y + intake.h / 2 },
      { x: intake.x + intake.w + 28, y: midY },
      { x: qc.x + qc.w / 2, y: midY },
      { x: qc.x + qc.w / 2, y: qc.y },
    ];
  }

  const rawEdges: MetricRfEdge[] = FLOW_EDGES.filter(
    (e) => e.id !== "e-release-quarantine" || showHold,
  ).map((e) => {
    const onHoldPath =
      showHold &&
      ((e.kind === "hold" &&
        (holdSet.has(e.source) || e.source === "release") &&
        holdSet.has(e.target)) ||
        (e.id === "e-intake-qc" && showHold) ||
        (e.kind === "main" &&
          holdSet.has(e.source) &&
          holdSet.has(e.target)));
    const handles = EDGE_HANDLES[e.id] ?? {};
    let bypassPoints: { x: number; y: number }[] | undefined;
    if (e.id === "e-qc-quarantine" && holdBypass) bypassPoints = holdBypass;
    if (e.id === "e-release-quarantine" && releaseHoldBypass)
      bypassPoints = releaseHoldBypass;
    if (e.id === "e-intake-qc" && intakeQcBypass && showHold)
      bypassPoints = intakeQcBypass;

    return {
      id: e.id,
      source: e.source,
      target: e.target,
      type: "metric",
      sourceHandle: handles.sourceHandle,
      targetHandle: handles.targetHandle,
      zIndex: onHoldPath || e.kind === "hold" ? 5 : 1,
      data: {
        kg: e.kg,
        rateLabel: e.rateLabel,
        kind: e.kind,
        onHoldPath,
        labelPosition: handles.labelPosition,
        labelOffsetY: handles.labelOffsetY,
        bypassPoints,
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 16,
        height: 16,
        color:
          onHoldPath || e.kind === "hold"
            ? "var(--edge-hold)"
            : e.kind === "return"
              ? "var(--edge-return)"
              : "var(--edge-main)",
      },
    };
  });

  return { nodes: laidOut, edges: rawEdges };
}

function FlowCanvas({
  selectedId,
  onSelect,
}: {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { nodes, edges } = useMemo(
    () => buildGraph(selectedId),
    [selectedId],
  );

  const onNodeClick = useCallback(
    (_e: React.MouseEvent, node: Node) => {
      onSelect(node.id);
    },
    [onSelect],
  );

  return (
    <div
      className="relative h-full min-h-[540px] w-full overflow-hidden"
      data-testid="flow-canvas"
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={onNodeClick}
        onPaneClick={() => onSelect(null)}
        minZoom={0.65}
        maxZoom={1.2}
        proOptions={{ hideAttribution: true }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        onlyRenderVisibleElements={false}
      >
        <Background gap={24} size={1} color="var(--border)" />
        <Controls showInteractive={false} position="bottom-right" />
        <FitViewOnResize />
      </ReactFlow>
      <FitViewButton />
    </div>
  );
}

export function ProductionFlowOverview({
  initialSelectedId = null,
}: {
  initialSelectedId?: string | null;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  const selected = selectedId ? getFlowStage(selectedId) ?? null : null;
  const holdActive = Boolean(selected?.isHoldPath);

  useEffect(() => {
    if (!selectedId || typeof window === "undefined") return;
    if (window.matchMedia("(min-width: 768px)").matches) return;
    const el = document.querySelector('[data-testid="flow-mobile-detail"]');
    el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [selectedId]);

  return (
    <div className="flow-overview -mx-4 flex min-h-[calc(100dvh-7rem)] flex-col bg-background md:-mx-6">
      <header className="border-b border-border px-4 pb-5 pt-2 md:px-6">
        <div className="flex items-start justify-between gap-6">
          <div className="min-w-0 max-w-2xl flex-1">
            <p className="text-xs font-medium tracking-wide text-text-tertiary">
              生产 · 流程总览
            </p>
            <h1 className="font-display mt-1 text-4xl font-extralight tracking-tight text-foreground md:text-5xl">
              生产流程
            </h1>
            <p className="mt-2 max-w-xl text-sm text-text-secondary">
              主链从左到右阅读；隔离为下方异常分支。连线标注重量与合格率。
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <DemoBadge />
              <button
                type="button"
                data-testid="select-hold-path"
                onClick={() => setSelectedId("quarantine")}
                className={cn(
                  "min-h-11 rounded-lg border px-3 text-sm",
                  holdActive
                    ? "border-status-hold bg-status-hold-bg text-status-hold"
                    : "border-border text-text-secondary hover:bg-bg-subtle",
                )}
              >
                查看隔离路径
              </button>
            </div>
          </div>
          <div
            className="hidden shrink-0 self-center rounded-xl border border-border bg-bg-elevated px-3 py-2 md:block"
            aria-hidden
          >
            <RoasterIsometric className="h-[120px] w-auto text-foreground/55" />
          </div>
        </div>
      </header>

      <div className="px-4 py-4 md:hidden">
        <FlowMobileSteps
          stages={FLOW_STAGES}
          selectedId={selectedId}
          onSelect={setSelectedId}
          showHoldPath={holdActive}
        />
        {selected ? (
          <div className="mt-4" data-testid="flow-mobile-detail">
            <FlowDetailPanel
              stage={selected}
              onClose={() => setSelectedId(null)}
            />
          </div>
        ) : null}
      </div>

      <div className="hidden min-h-0 flex-1 md:grid md:grid-cols-[minmax(0,1fr)_280px]">
        <ReactFlowProvider>
          <FlowCanvas selectedId={selectedId} onSelect={setSelectedId} />
        </ReactFlowProvider>
        <FlowDetailPanel
          stage={selected}
          onClose={() => setSelectedId(null)}
        />
      </div>

      <FlowTimeline data={FLOW_TIMELINE} />
    </div>
  );
}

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
import { FlowViewSwitch } from "@/components/flow/flow-view-switch";
import {
  DEFAULT_FLOW_VIEW,
  type FlowCanvasView,
} from "@/components/flow/flow-view";
import {
  buildHoldBypassPath,
  buildReleaseHoldBypassPath,
  buildReturnBypassPath,
  getNodeRects,
  holdBypassLabelAnchor,
  layoutProductionFlow,
  returnBypassLabelAnchor,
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
    labelOffsetY: -22,
  },
  "e-roasted-ship": { sourceHandle: "right", targetHandle: "left" },
  "e-qc-quarantine": {
    sourceHandle: "bottom",
    targetHandle: "top",
    labelOffsetY: -18,
  },
  "e-cupping-roast": {
    sourceHandle: "bottom",
    targetHandle: "bottom-tgt",
    labelOffsetY: -16,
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

  const cupping = rects.find((r) => r.id === "cupping");
  const roast = rects.find((r) => r.id === "roast");
  let returnBypass: { x: number; y: number }[] | undefined;
  if (cupping && roast) {
    returnBypass = buildReturnBypassPath(cupping, roast, rects);
  }

  // 问题源头→质检走顶行下方，避开隔离红线的横向段
  let intakeQcBypass: { x: number; y: number }[] | undefined;
  if (showHold && intake && qc) {
    const midY = intake.y + intake.h + 78;
    intakeQcBypass = [
      { x: intake.x + intake.w, y: intake.y + intake.h / 2 },
      { x: intake.x + intake.w + 28, y: intake.y + intake.h / 2 },
      { x: intake.x + intake.w + 28, y: midY },
      { x: qc.x + qc.w / 2, y: midY },
      { x: qc.x + qc.w / 2, y: qc.y },
    ];
  }

  const mapped: MetricRfEdge[] = FLOW_EDGES.filter(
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
    let labelPoint: { x: number; y: number } | undefined;
    if (e.id === "e-qc-quarantine" && holdBypass && quarantine) {
      bypassPoints = holdBypass;
      labelPoint = holdBypassLabelAnchor(holdBypass, quarantine);
    }
    if (e.id === "e-release-quarantine" && releaseHoldBypass)
      bypassPoints = releaseHoldBypass;
    if (e.id === "e-cupping-roast" && returnBypass) {
      bypassPoints = returnBypass;
      labelPoint = returnBypassLabelAnchor(returnBypass);
    }
    if (e.id === "e-intake-qc" && intakeQcBypass && showHold)
      bypassPoints = intakeQcBypass;
    const isHoldEdge = e.kind === "hold" || onHoldPath;

    return {
      id: e.id,
      source: e.source,
      target: e.target,
      type: "metric",
      sourceHandle: handles.sourceHandle,
      targetHandle: handles.targetHandle,
      // 隔离红线置顶，配合底衬描边遮蔽交叉的主流程线
      zIndex: isHoldEdge ? 12 : e.kind === "return" ? 4 : 1,
      className: isHoldEdge ? "flow-edge-hold" : undefined,
      data: {
        kg: e.kg,
        rateLabel: e.rateLabel,
        kind: e.kind,
        onHoldPath,
        brief: e.brief,
        labelPosition: handles.labelPosition,
        labelOffsetY: handles.labelOffsetY,
        labelPoint,
        bypassPoints,
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 16,
        height: 16,
        color:
          isHoldEdge
            ? "var(--edge-hold)"
            : e.kind === "return"
              ? "var(--edge-return)"
              : "var(--edge-main)",
      },
    };
  });

  // SVG 绘制顺序：主链 → 回流 → 隔离（红线最后画，遮蔽交叉段）
  const rawEdges = [...mapped].sort((a, b) => {
    const rank = (e: MetricRfEdge) =>
      e.data?.kind === "hold" || e.data?.onHoldPath
        ? 2
        : e.data?.kind === "return"
          ? 1
          : 0;
    return rank(a) - rank(b);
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
  const [briefEdgeId, setBriefEdgeId] = useState<string | null>(null);
  const graph = useMemo(() => buildGraph(selectedId), [selectedId]);

  const onToggleBrief = useCallback((edgeId: string) => {
    setBriefEdgeId((prev) => (prev === edgeId ? null : edgeId));
  }, []);

  const edges = useMemo(
    () =>
      graph.edges.map((e) => ({
        ...e,
        data: {
          ...e.data!,
          briefOpen: briefEdgeId === e.id,
          onToggleBrief,
        },
      })),
    [graph.edges, briefEdgeId, onToggleBrief],
  );

  const onNodeClick = useCallback(
    (_e: React.MouseEvent, node: Node) => {
      setBriefEdgeId(null);
      onSelect(node.id);
    },
    [onSelect],
  );

  return (
    <div
      className="relative h-full min-h-0 w-full overflow-hidden"
      data-testid="flow-canvas"
    >
      <ReactFlow
        nodes={graph.nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={onNodeClick}
        onPaneClick={() => {
          setBriefEdgeId(null);
          onSelect(null);
        }}
        minZoom={0.35}
        maxZoom={1.25}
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
  const [view, setView] = useState<FlowCanvasView>(DEFAULT_FLOW_VIEW);
  const [overviewOpen, setOverviewOpen] = useState(true);
  const selected = selectedId ? getFlowStage(selectedId) ?? null : null;
  const holdActive = Boolean(selected?.isHoldPath);

  useEffect(() => {
    if (!selectedId || typeof window === "undefined") return;
    if (window.matchMedia("(min-width: 768px)").matches) return;
    const el = document.querySelector('[data-testid="flow-mobile-detail"]');
    el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [selectedId]);

  return (
    <div className="flow-overview -mx-4 flex min-h-[calc(100dvh-7rem)] flex-col bg-background md:-mx-6 md:h-[calc(100dvh-7rem)]">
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
              主链从左到右阅读；隔离红线遮蔽交叉的主流程。点击连线标注可查看简述。
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <DemoBadge />
              <FlowViewSwitch view={view} onChange={setView} />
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

      <div
        className={cn(
          "hidden min-h-0 flex-1 md:grid",
          overviewOpen
            ? "md:grid-cols-[minmax(0,1fr)_22rem]"
            : "md:grid-cols-[minmax(0,1fr)_3rem]",
        )}
      >
        {view === "topology" ? (
          <ReactFlowProvider>
            <FlowCanvas selectedId={selectedId} onSelect={setSelectedId} />
          </ReactFlowProvider>
        ) : (
          <div
            className="h-full min-h-0 overflow-y-auto px-4 py-4 md:px-6"
            data-testid="flow-steps-desktop"
          >
            <div className="mx-auto max-w-xl">
              <FlowMobileSteps
                stages={FLOW_STAGES}
                selectedId={selectedId}
                onSelect={setSelectedId}
                showHoldPath={holdActive}
              />
            </div>
          </div>
        )}
        <FlowDetailPanel
          stage={selected}
          onClose={() => setSelectedId(null)}
          collapsed={!overviewOpen}
          onToggleCollapsed={() => setOverviewOpen((open) => !open)}
        />
      </div>

      <FlowTimeline data={FLOW_TIMELINE} />
    </div>
  );
}

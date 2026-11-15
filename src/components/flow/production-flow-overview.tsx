"use client";

import { useCallback, useMemo, useState } from "react";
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
import { FlowDetailPanel } from "@/components/flow/flow-detail-panel";
import { FlowMetricEdge, type MetricRfEdge } from "@/components/flow/flow-metric-edge";
import { FlowMobileSteps } from "@/components/flow/flow-mobile-steps";
import { FlowStageNode, type StageRfNode } from "@/components/flow/flow-stage-node";
import { FlowTimeline } from "@/components/flow/flow-timeline";
import { layoutWithDagre } from "@/components/flow/layout-with-dagre";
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
    },
  }));

  const rawEdges: MetricRfEdge[] = FLOW_EDGES.map((e) => {
    const onHoldPath =
      showHold &&
      ((e.kind === "hold" && holdSet.has(e.source) && holdSet.has(e.target)) ||
        (e.kind === "main" &&
          holdSet.has(e.source) &&
          holdSet.has(e.target) &&
          FLOW_HOLD_PATH.includes(e.source) &&
          FLOW_HOLD_PATH.includes(e.target)));
    return {
      id: e.id,
      source: e.source,
      target: e.target,
      type: "metric",
      data: {
        kg: e.kg,
        rateLabel: e.rateLabel,
        kind: e.kind,
        onHoldPath,
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 14,
        height: 14,
        color: onHoldPath
          ? "var(--status-hold)"
          : e.kind === "return"
            ? "var(--accent-orange)"
            : e.kind === "hold"
              ? "var(--status-hold)"
              : "var(--border-strong)",
      },
    };
  });

  const nodes = layoutWithDagre(rawNodes, rawEdges, "LR");
  return { nodes, edges: rawEdges };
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
    <div className="relative h-full min-h-[420px] w-full" data-testid="flow-canvas">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={onNodeClick}
        onPaneClick={() => onSelect(null)}
        fitView
        fitViewOptions={{ padding: 0.18 }}
        minZoom={0.45}
        maxZoom={1.4}
        proOptions={{ hideAttribution: true }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
      >
        <Background gap={22} size={1} color="var(--border)" />
        <Controls showInteractive={false} />
      </ReactFlow>
      <RoasterIsometric className="pointer-events-none absolute bottom-3 left-3 h-24 w-auto text-border-strong opacity-50" />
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

  return (
    <div className="flow-overview -mx-4 flex min-h-[calc(100dvh-7rem)] flex-col bg-background md:-mx-6">
      <header className="relative overflow-hidden border-b border-border px-4 pb-5 pt-2 md:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 max-w-3xl">
            <p className="text-xs font-medium tracking-wide text-text-tertiary">
              生产 · 流程总览
            </p>
            <h1 className="font-display mt-1 text-4xl font-extralight tracking-tight text-foreground md:text-5xl">
              生产流程
            </h1>
            <p className="mt-2 max-w-xl text-sm text-text-secondary">
              从生豆入库到出库的流转链路。连线标注重量与合格率；隔离批次以红色路径追溯至问题源头。
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <DemoBadge />
            <button
              type="button"
              data-testid="select-hold-path"
              onClick={() => setSelectedId("quarantine")}
              className={cn(
                "min-h-11 rounded-md border px-3 text-sm",
                holdActive
                  ? "border-status-hold bg-status-hold-bg text-status-hold"
                  : "border-border text-text-secondary hover:bg-bg-subtle",
              )}
            >
              查看隔离路径
            </button>
          </div>
        </div>
        <RoasterIsometric className="pointer-events-none absolute -right-2 top-0 hidden h-36 w-auto text-border-strong opacity-40 md:block" />
      </header>

      {/* Mobile vertical steps */}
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

      {/* Desktop: canvas + detail */}
      <div className="hidden min-h-0 flex-1 md:grid md:grid-cols-[minmax(0,1fr)_320px]">
        <ReactFlowProvider>
          <FlowCanvas selectedId={selectedId} onSelect={setSelectedId} />
        </ReactFlowProvider>
        <FlowDetailPanel
          stage={selected}
          onClose={() => setSelectedId(null)}
        />
      </div>

      <div className="hidden md:block">
        <FlowTimeline data={FLOW_TIMELINE} />
      </div>
      <div className="md:hidden">
        <FlowTimeline data={FLOW_TIMELINE} />
      </div>
    </div>
  );
}

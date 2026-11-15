import dagre from "@dagrejs/dagre";
import { Position, type Edge, type Node } from "@xyflow/react";

/** 约 200–220：三列布局可在桌面画布内接近 1:1 缩放 */
export const FLOW_NODE_W = 216;
export const FLOW_NODE_H = 128;

/**
 * 三列 × 三行：主链折行 + 隔离在右下，避免八节点单行被 fitView 缩到不可读。
 *
 * 生豆 → 质检 → 排产
 * 烘焙 → 杯测 → 放行
 * 熟豆 → 出库 → 隔离
 */
export function layoutProductionFlow<N extends Node>(nodes: N[]): N[] {
  const col = FLOW_NODE_W + 56;
  const row = FLOW_NODE_H + 72;

  const grid: { id: string; c: number; r: number }[] = [
    { id: "intake", c: 0, r: 0 },
    { id: "qc", c: 1, r: 0 },
    { id: "plan", c: 2, r: 0 },
    { id: "roast", c: 0, r: 1 },
    { id: "cupping", c: 1, r: 1 },
    { id: "release", c: 2, r: 1 },
    { id: "roasted", c: 0, r: 2 },
    { id: "ship", c: 1, r: 2 },
    { id: "quarantine", c: 2, r: 2 },
  ];

  const pos = new Map(
    grid.map((g) => [g.id, { x: g.c * col, y: g.r * row, c: g.c, r: g.r }]),
  );

  return nodes.map((n) => {
    const p = pos.get(n.id) ?? { x: 0, y: 0, c: 0, r: 0 };

    // 默认左右；折行处用上下
    let sourcePosition = Position.Right;
    let targetPosition = Position.Left;
    if (n.id === "plan") sourcePosition = Position.Bottom;
    if (n.id === "roast") targetPosition = Position.Top;
    if (n.id === "release") sourcePosition = Position.Bottom;
    if (n.id === "roasted") targetPosition = Position.Top;
    if (n.id === "qc") {
      /* also branches down-right to quarantine via right/bottom */
    }
    if (n.id === "quarantine") {
      targetPosition = Position.Top;
      sourcePosition = Position.Left;
    }

    return {
      ...n,
      sourcePosition,
      targetPosition,
      position: { x: p.x, y: p.y },
      style: { width: FLOW_NODE_W, height: FLOW_NODE_H },
    };
  });
}

export function layoutWithDagre<N extends Node, E extends Edge>(
  nodes: N[],
  edges: E[],
  direction: "LR" | "TB" = "LR",
): N[] {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir: direction,
    nodesep: 48,
    ranksep: 72,
    marginx: 20,
    marginy: 20,
  });

  for (const n of nodes) {
    g.setNode(n.id, { width: FLOW_NODE_W, height: FLOW_NODE_H });
  }
  for (const e of edges) {
    g.setEdge(e.source, e.target);
  }

  dagre.layout(g);

  const isH = direction === "LR";
  return nodes.map((n) => {
    const p = g.node(n.id);
    return {
      ...n,
      targetPosition: isH ? Position.Left : Position.Top,
      sourcePosition: isH ? Position.Right : Position.Bottom,
      position: {
        x: p.x - FLOW_NODE_W / 2,
        y: p.y - FLOW_NODE_H / 2,
      },
      style: { width: FLOW_NODE_W, height: FLOW_NODE_H },
    };
  });
}

import { Position, type Node } from "@xyflow/react";

export const FLOW_NODE_W = 216;
export const FLOW_NODE_H = 132;
/** 列间距约 100px */
export const FLOW_COL_GAP = 100;
export const FLOW_ROW_GAP = 88;

export type NodeRect = { id: string; x: number; y: number; w: number; h: number };

/**
 * 三个从左到右泳道 + 下方隔离分支（非主链末节点）
 * 泳道1：生豆→质检
 * 泳道2：排产→烘焙→杯测→放行
 * 泳道3：熟豆→出库
 * 隔离：质检正下方偏右
 */
export function layoutProductionFlow<N extends Node>(nodes: N[]): N[] {
  const col = FLOW_NODE_W + FLOW_COL_GAP;
  const row = FLOW_NODE_H + FLOW_ROW_GAP;

  const pos: Record<string, { x: number; y: number }> = {
    intake: { x: 0, y: 0 },
    qc: { x: col, y: 0 },
    plan: { x: 0, y: row },
    roast: { x: col, y: row },
    cupping: { x: col * 2, y: row },
    release: { x: col * 3, y: row },
    roasted: { x: col * 2, y: row * 2 },
    ship: { x: col * 3, y: row * 2 },
    // 隔离在主链下方、质检与排产之间的空隙，避免落在烘焙正下方
    quarantine: { x: Math.round(col * 0.42), y: row * 2 },
  };

  return nodes.map((n) => {
    const p = pos[n.id] ?? { x: 0, y: 0 };
    return {
      ...n,
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
      position: p,
      style: { width: FLOW_NODE_W, height: FLOW_NODE_H },
    };
  });
}

export function getNodeRects(
  nodes: { id: string; position: { x: number; y: number } }[],
): NodeRect[] {
  return nodes.map((n) => ({
    id: n.id,
    x: n.position.x,
    y: n.position.y,
    w: FLOW_NODE_W,
    h: FLOW_NODE_H,
  }));
}

/** 轴对齐矩形与线段是否相交（含边界内穿过） */
export function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rect: NodeRect,
  padding = 2,
): boolean {
  const left = rect.x - padding;
  const right = rect.x + rect.w + padding;
  const top = rect.y - padding;
  const bottom = rect.y + rect.h + padding;

  // 端点在矩形内（排除端点贴边连接点）
  const inside = (x: number, y: number) =>
    x > left && x < right && y > top && y < bottom;
  if (inside(x1, y1) || inside(x2, y2)) return true;

  const edges: [number, number, number, number][] = [
    [left, top, right, top],
    [right, top, right, bottom],
    [right, bottom, left, bottom],
    [left, bottom, left, top],
  ];
  return edges.some(([ax, ay, bx, by]) =>
    segmentsCross(x1, y1, x2, y2, ax, ay, bx, by),
  );
}

function segmentsCross(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  x4: number,
  y4: number,
): boolean {
  const d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
  if (Math.abs(d) < 1e-9) return false;
  const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d;
  const u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d;
  return t > 0.02 && t < 0.98 && u >= 0 && u <= 1;
}

/**
 * 为隔离追溯线生成绕开节点的折线点（正交）。
 * 优先走质检左侧列间通道下探，避免穿过排产/烘焙矩形。
 */
export function buildHoldBypassPath(
  source: NodeRect,
  target: NodeRect,
  obstacles: NodeRect[],
): { x: number; y: number }[] {
  const sx = source.x + source.w / 2;
  const sy = source.y + source.h;
  const tx = target.x + target.w / 2;
  const ty = target.y;

  const others = obstacles.filter(
    (o) => o.id !== source.id && o.id !== target.id,
  );

  // 列间通道：源卡片左侧空隙
  const corridorLeft = source.x - 52;
  const stubY = sy + 28;
  const approachY = ty - 28;

  const candidates: { x: number; y: number }[][] = [
    [
      { x: sx, y: sy },
      { x: sx, y: stubY },
      { x: corridorLeft, y: stubY },
      { x: corridorLeft, y: approachY },
      { x: tx, y: approachY },
      { x: tx, y: ty },
    ],
    // 备选：右侧绕开后再落到目标
    [
      { x: sx, y: sy },
      { x: sx, y: stubY },
      { x: source.x + source.w + 48, y: stubY },
      { x: source.x + source.w + 48, y: approachY },
      { x: tx, y: approachY },
      { x: tx, y: ty },
    ],
  ];

  for (const path of candidates) {
    let ok = true;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i]!;
      const b = path[i + 1]!;
      for (const o of others) {
        if (segmentIntersectsRect(a.x, a.y, b.x, b.y, o, 4)) {
          ok = false;
          break;
        }
      }
      if (!ok) break;
    }
    if (ok) return path;
  }
  return candidates[0]!;
}

/**
 * 放行 → 隔离：走泳道行间通道水平绕行，避免从熟豆库存卡片内穿出。
 */
export function buildReleaseHoldBypassPath(
  source: NodeRect,
  target: NodeRect,
  obstacles: NodeRect[],
): { x: number; y: number }[] {
  const sx = source.x + source.w / 2;
  const sy = source.y + source.h;
  const tx = target.x + target.w / 2;
  const ty = target.y;

  const others = obstacles.filter(
    (o) => o.id !== source.id && o.id !== target.id,
  );

  // 行间通道：源底边下方、目标顶边上方之间
  const corridorY = Math.min(
    sy + Math.max(36, Math.floor((ty - sy) * 0.35)),
    ty - 36,
  );

  const candidates: { x: number; y: number }[][] = [
    [
      { x: sx, y: sy },
      { x: sx, y: corridorY },
      { x: tx, y: corridorY },
      { x: tx, y: ty },
    ],
    // 备选：先左移再下探，避开右侧节点
    [
      { x: sx, y: sy },
      { x: sx, y: sy + 24 },
      { x: Math.min(sx, tx) - 40, y: sy + 24 },
      { x: Math.min(sx, tx) - 40, y: corridorY },
      { x: tx, y: corridorY },
      { x: tx, y: ty },
    ],
  ];

  for (const path of candidates) {
    let ok = true;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i]!;
      const b = path[i + 1]!;
      for (const o of others) {
        if (segmentIntersectsRect(a.x, a.y, b.x, b.y, o, 4)) {
          ok = false;
          break;
        }
      }
      if (!ok) break;
    }
    if (ok) return path;
  }
  return candidates[0]!;
}

/** 检测折线路径是否穿过任何障碍矩形 */
export function pathCrossesNodes(
  points: { x: number; y: number }[],
  obstacles: NodeRect[],
  ignoreIds: string[] = [],
): boolean {
  const ignore = new Set(ignoreIds);
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    for (const o of obstacles) {
      if (ignore.has(o.id)) continue;
      if (segmentIntersectsRect(a.x, a.y, b.x, b.y, o, 4)) return true;
    }
  }
  return false;
}

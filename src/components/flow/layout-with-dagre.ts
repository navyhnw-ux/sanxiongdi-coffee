import { Position, type Node } from "@xyflow/react";

export const FLOW_NODE_W = 216;
export const FLOW_NODE_H = 132;
/** 列间距留给领料等主链标注，不再和隔离红线共用 */
export const FLOW_COL_GAP = 140;
/** 行间距留给下方回流通道 */
export const FLOW_ROW_GAP = 120;
/** 隔离红线走最左列外侧，不进入排产—烘焙走廊 */
const HOLD_GUTTER = 44;

export type NodeRect = { id: string; x: number; y: number; w: number; h: number };

/**
 * 三个从左到右泳道 + 左下隔离分支（非主链末节点）
 * 泳道1：生豆→质检
 * 泳道2：排产→烘焙→杯测→放行
 * 泳道3：熟豆→出库
 * 隔离：排产正下方的左列，不占排产与烘焙之间的领料走廊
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
    quarantine: { x: 0, y: row * 2 },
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

function pathHitsObstacles(
  path: { x: number; y: number }[],
  obstacles: NodeRect[],
): boolean {
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i]!;
    const b = path[i + 1]!;
    for (const o of obstacles) {
      if (segmentIntersectsRect(a.x, a.y, b.x, b.y, o, 4)) return true;
    }
  }
  return false;
}

/**
 * 质检 → 隔离：沿最左列外侧下探，再从隔离仓上方进入。
 * 不走排产与烘焙之间的领料走廊。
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
  const leftEdge = Math.min(source.x, target.x, ...others.map((o) => o.x));

  const make = (gutterX: number, stubDrop: number, approachGap: number) => {
    const stubY = sy + stubDrop;
    const approachY = ty - approachGap;
    return [
      { x: sx, y: sy },
      { x: sx, y: stubY },
      { x: gutterX, y: stubY },
      { x: gutterX, y: approachY },
      { x: tx, y: approachY },
      { x: tx, y: ty },
    ];
  };

  const candidates = [
    make(leftEdge - HOLD_GUTTER, 32, 40),
    make(leftEdge - HOLD_GUTTER - 28, 24, 52),
  ];

  for (const path of candidates) {
    if (!pathHitsObstacles(path, others)) return path;
  }
  return candidates[0]!;
}

/**
 * 「复测不过」标注落在隔离仓上方的行间通道，靠左列内侧，避开领料走廊。
 */
export function holdBypassLabelAnchor(
  path: { x: number; y: number }[],
  target: NodeRect,
): { x: number; y: number } {
  for (let i = path.length - 2; i >= 0; i--) {
    const a = path[i]!;
    const b = path[i + 1]!;
    const horizontal = Math.abs(a.y - b.y) < 1 && Math.abs(a.x - b.x) > 8;
    const aboveTarget = a.y < target.y && a.y > target.y - target.h;
    if (!horizontal || !aboveTarget) continue;
    const left = Math.min(a.x, b.x);
    const right = Math.max(a.x, b.x);
    return { x: left + (right - left) * 0.72, y: a.y };
  }
  const mid = path[Math.floor(path.length / 2)] ?? {
    x: target.x + target.w / 2,
    y: target.y,
  };
  return mid;
}

/**
 * 杯测 → 烘焙的退回重焙：走两行卡片之间偏下的通道，
 * 不贴主链标注，也不穿卡片。
 */
export function buildReturnBypassPath(
  source: NodeRect,
  target: NodeRect,
  obstacles: NodeRect[],
): { x: number; y: number }[] {
  // 从杯测底边偏左下探，避开正下方熟豆顶边（放行箭头的落点）
  const sx = source.x + source.w * 0.22;
  const sy = source.y + source.h;
  const tx = target.x + target.w * 0.78;
  const ty = target.y + target.h;

  const others = obstacles.filter(
    (o) => o.id !== source.id && o.id !== target.id,
  );
  const nextTop = others
    .filter((o) => o.y >= sy - 1)
    .reduce((min, o) => Math.min(min, o.y), sy + FLOW_ROW_GAP);

  const candidates = [40, 56, 28].map((gap) => {
    const dip = nextTop - gap;
    return [
      { x: sx, y: sy },
      { x: sx, y: dip },
      { x: tx, y: dip },
      { x: tx, y: ty },
    ];
  });

  for (const path of candidates) {
    if (!pathHitsObstacles(path, others)) return path;
  }
  return candidates[0]!;
}

/** 退回重焙标注放在下方水平段中点。 */
export function returnBypassLabelAnchor(path: { x: number; y: number }[]): {
  x: number;
  y: number;
} {
  let best: { x: number; y: number; len: number } | null = null;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i]!;
    const b = path[i + 1]!;
    if (Math.abs(a.y - b.y) > 1) continue;
    const len = Math.abs(b.x - a.x);
    if (!best || len > best.len) {
      best = { x: (a.x + b.x) / 2, y: a.y, len };
    }
  }
  return best ?? path[0] ?? { x: 0, y: 0 };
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

  // 行间通道偏上，把偏下的位置留给「退回重焙」
  const gap = ty - sy;
  const corridorY = Math.min(
    sy + Math.max(36, Math.floor(gap * 0.32)),
    ty - 48,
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

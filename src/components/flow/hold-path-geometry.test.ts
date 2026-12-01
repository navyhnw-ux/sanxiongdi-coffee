import { describe, expect, it } from "vitest";
import {
  buildHoldBypassPath,
  buildReleaseHoldBypassPath,
  buildReturnBypassPath,
  getNodeRects,
  holdBypassLabelAnchor,
  layoutProductionFlow,
  pathCrossesNodes,
  returnBypassLabelAnchor,
  segmentIntersectsRect,
  type NodeRect,
} from "@/components/flow/layout-with-dagre";
import { FLOW_STAGES } from "@/data/production-flow-demo";

function planRoastLane(rects: NodeRect[]): NodeRect {
  const plan = rects.find((r) => r.id === "plan")!;
  const roast = rects.find((r) => r.id === "roast")!;
  return {
    id: "plan-roast-lane",
    x: plan.x + plan.w,
    y: plan.y,
    w: roast.x - (plan.x + plan.w),
    h: plan.h,
  };
}

describe("hold path geometry", () => {
  const nodes = layoutProductionFlow(
    FLOW_STAGES.map((s) => ({
      id: s.id,
      position: { x: 0, y: 0 },
      data: s,
    })),
  );
  const rects = getNodeRects(nodes);

  it("segmentIntersectsRect detects crossing a card", () => {
    const plan = rects.find((r) => r.id === "plan")!;
    // 水平线穿过 plan 中部
    expect(
      segmentIntersectsRect(
        plan.x - 20,
        plan.y + plan.h / 2,
        plan.x + plan.w + 20,
        plan.y + plan.h / 2,
        plan,
      ),
    ).toBe(true);
  });

  it("qc → quarantine bypass does not cross other node rectangles", () => {
    const qc = rects.find((r) => r.id === "qc")!;
    const quarantine = rects.find((r) => r.id === "quarantine")!;
    const roast = rects.find((r) => r.id === "roast")!;
    const path = buildHoldBypassPath(qc, quarantine, rects);
    expect(path.length).toBeGreaterThanOrEqual(3);
    const crosses = pathCrossesNodes(path, rects, ["qc", "quarantine"]);
    expect(crosses).toBe(false);
    // 显式：不得穿过烘焙节点
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i]!;
      const b = path[i + 1]!;
      expect(
        segmentIntersectsRect(a.x, a.y, b.x, b.y, roast, 4),
      ).toBe(false);
    }
  });

  it("quarantine is not placed as the last main-chain node", () => {
    const q = rects.find((r) => r.id === "quarantine")!;
    const ship = rects.find((r) => r.id === "ship")!;
    const release = rects.find((r) => r.id === "release")!;
    const plan = rects.find((r) => r.id === "plan")!;
    expect(q.y).toBeGreaterThan(release.y);
    expect(q.x).toBeLessThan(ship.x);
    // 隔离仓落在左列，不伸进排产与烘焙之间的领料走廊
    expect(q.x + q.w).toBeLessThanOrEqual(plan.x + plan.w);
    expect(q.y).toBeGreaterThan(plan.y + plan.h);
  });

  it("main-chain columns leave room for the 领料 label", () => {
    const plan = rects.find((r) => r.id === "plan")!;
    const roast = rects.find((r) => r.id === "roast")!;
    expect(roast.x - (plan.x + plan.w)).toBeGreaterThanOrEqual(140);
  });

  it("qc → quarantine label stays out of the 领料 corridor", () => {
    const qc = rects.find((r) => r.id === "qc")!;
    const quarantine = rects.find((r) => r.id === "quarantine")!;
    const plan = rects.find((r) => r.id === "plan")!;
    const path = buildHoldBypassPath(qc, quarantine, rects);
    const lane = planRoastLane(rects);
    expect(pathCrossesNodes(path, [lane])).toBe(false);
    const anchor = holdBypassLabelAnchor(path, quarantine);
    expect(anchor.x).toBeLessThan(lane.x);
    expect(anchor.x).toBeGreaterThanOrEqual(quarantine.x);
    expect(anchor.x).toBeLessThanOrEqual(quarantine.x + quarantine.w);
    expect(anchor.y).toBeGreaterThan(plan.y + plan.h);
    expect(anchor.y).toBeLessThan(quarantine.y);
  });

  it("return path runs low and misses cards and the 领料 corridor", () => {
    const cupping = rects.find((r) => r.id === "cupping")!;
    const roast = rects.find((r) => r.id === "roast")!;
    const roasted = rects.find((r) => r.id === "roasted")!;
    const path = buildReturnBypassPath(cupping, roast, rects);
    expect(path.length).toBeGreaterThanOrEqual(4);
    expect(pathCrossesNodes(path, rects, ["cupping", "roast"])).toBe(false);
    expect(pathCrossesNodes(path, [planRoastLane(rects)])).toBe(false);
    const anchor = returnBypassLabelAnchor(path);
    const cardBottom = cupping.y + cupping.h;
    expect(anchor.y).toBeGreaterThan(cardBottom + 64);
    expect(anchor.y).toBeLessThan(roasted.y - 16);
    expect(anchor.x).toBeGreaterThan(roast.x + roast.w);
    expect(anchor.x).toBeLessThan(cupping.x);
    const roastedCenter = roasted.x + roasted.w / 2;
    expect(path[0]!.x).toBeLessThan(roastedCenter - 24);
  });

  it("release → quarantine bypass stays in row corridor and misses roasted", () => {
    const release = rects.find((r) => r.id === "release")!;
    const quarantine = rects.find((r) => r.id === "quarantine")!;
    const roasted = rects.find((r) => r.id === "roasted")!;
    const path = buildReleaseHoldBypassPath(release, quarantine, rects);
    expect(path.length).toBeGreaterThanOrEqual(3);
    expect(pathCrossesNodes(path, rects, ["release", "quarantine"])).toBe(
      false,
    );
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i]!;
      const b = path[i + 1]!;
      expect(segmentIntersectsRect(a.x, a.y, b.x, b.y, roasted, 4)).toBe(false);
    }
  });
});

import { describe, expect, it } from "vitest";
import {
  buildHoldBypassPath,
  buildReleaseHoldBypassPath,
  getNodeRects,
  layoutProductionFlow,
  pathCrossesNodes,
  segmentIntersectsRect,
} from "@/components/flow/layout-with-dagre";
import { FLOW_STAGES } from "@/data/production-flow-demo";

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
    expect(q.y).toBeGreaterThan(release.y);
    expect(q.x).toBeLessThan(ship.x);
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

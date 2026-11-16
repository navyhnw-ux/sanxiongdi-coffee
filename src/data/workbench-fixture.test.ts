import { describe, expect, it } from "vitest";
import {
  DEMO_WORKBENCH_SNAPSHOT,
  liveUnavailableSnapshot,
} from "./workbench-fixture";

describe("workbench-fixture", () => {
  it("演示快照带 demo 标记且含生产/待办/活动", () => {
    expect(DEMO_WORKBENCH_SNAPSHOT.mode).toBe("demo");
    expect(DEMO_WORKBENCH_SNAPSHOT.loadState).toBe("ready");
    expect(DEMO_WORKBENCH_SNAPSHOT.production.length).toBeGreaterThan(0);
    expect(DEMO_WORKBENCH_SNAPSHOT.inbox.length).toBeGreaterThan(0);
    expect(DEMO_WORKBENCH_SNAPSHOT.activities.length).toBeGreaterThan(0);
  });

  it("真实未接入快照不得夹带演示批次", () => {
    const live = liveUnavailableSnapshot("云端工作室");
    expect(live.mode).toBe("live");
    expect(live.loadState).toBe("unavailable");
    expect(live.production).toEqual([]);
    expect(live.inbox).toEqual([]);
    expect(live.activities).toEqual([]);
    expect(live.summary).toEqual({
      pendingRoasts: 0,
      pendingCuppings: 0,
      pendingShipments: 0,
    });
  });
});

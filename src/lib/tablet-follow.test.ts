import { describe, expect, it } from "vitest";
import { decideWriteApiAccess } from "@/lib/role-access-matrix";
import {
  isStaleSnapshot,
  isTabletReadGet,
  latestSampleReading,
  partitionBatches,
  TABLET_STALE_MS,
} from "./tablet-follow";

describe("平板跟随的纯规则", () => {
  it("进行中与历史分开，不把草稿当成正在烘焙", () => {
    const rows = [
      { status: "roasting", updatedAt: "2026-11-29T01:00:00.000Z", id: "a" },
      { status: "draft", updatedAt: "2026-11-29T03:00:00.000Z", id: "b" },
      { status: "ready", updatedAt: "2026-11-29T02:00:00.000Z", id: "c" },
    ];
    const groups = partitionBatches(rows);
    expect(groups.inProgress.map((row) => row.id)).toEqual(["c", "a"]);
    expect(groups.history.map((row) => row.id)).toEqual(["b"]);
  });

  it("没有曲线采样时不给出炉温", () => {
    expect(latestSampleReading([])).toBeNull();
    expect(latestSampleReading(null)).toBeNull();
    expect(latestSampleReading([{ btC: null, etC: null }])).toBeNull();
    expect(latestSampleReading([{ tSeconds: 12, btC: 196, etC: 180 }])).toEqual({
      tSeconds: 12,
      btC: 196,
      etC: 180,
    });
  });

  it("超过刷新窗口记为过期", () => {
    const success = "2026-11-29T00:00:00.000Z";
    expect(isStaleSnapshot(success, Date.parse(success) + TABLET_STALE_MS)).toBe(false);
    expect(isStaleSnapshot(success, Date.parse(success) + TABLET_STALE_MS + 1)).toBe(
      true,
    );
    expect(isStaleSnapshot(null, Date.now())).toBe(false);
  });

  it("只读路径包含批次、曲线和库存，不包含写接口", () => {
    expect(isTabletReadGet("/api/roast-batches")).toBe(true);
    expect(isTabletReadGet("/api/roast-batches/batch-1")).toBe(true);
    expect(isTabletReadGet("/api/roast-batches/batch-1/curve?latest=1")).toBe(true);
    expect(isTabletReadGet("/api/green-bean-lots")).toBe(true);
    expect(isTabletReadGet("/api/roasted-lots")).toBe(true);
    expect(isTabletReadGet("/api/roast-batches/batch-1/events")).toBe(false);
    expect(isTabletReadGet("/api/orders")).toBe(false);
  });

  it("viewer 调用烘焙与库存写接口仍被拒绝", () => {
    expect(decideWriteApiAccess("viewer", "roast_issue")).toBe("deny");
    expect(decideWriteApiAccess("viewer", "roast_return")).toBe("deny");
    expect(decideWriteApiAccess("viewer", "finish_roast")).toBe("deny");
    expect(decideWriteApiAccess("viewer", "inventory_release")).toBe("deny");
    expect(decideWriteApiAccess("roaster", "roast_issue")).toBe("allow");
  });
});

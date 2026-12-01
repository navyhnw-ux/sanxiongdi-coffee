import { describe, expect, it } from "vitest";
import { decideWriteApiAccess } from "@/lib/role-access-matrix";
import {
  curveSurface,
  detailHeadline,
  eventSurface,
  formatTabletTime,
  isRevokedRead,
  isStaleSnapshot,
  isTabletReadGet,
  latestSampleReading,
  listSurface,
  partitionBatches,
  showInitialError,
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

  it("北京时间不跟运行机器的本地时区", () => {
    const formatted = formatTabletTime("2026-11-29T10:00:00.000Z");
    expect(formatted).toContain("18:00:00");
    expect(formatted).toContain("2026");
    expect(formatted).not.toContain("10:00:00");
    expect(formatTabletTime(null)).toBe("尚无");
  });

  it("加载和失败都不显示空列表，成功后的空才是空", () => {
    expect(
      listSurface({ loading: true, failed: false, hasSuccess: false, count: 0 }),
    ).toBe("loading");
    expect(
      listSurface({ loading: false, failed: true, hasSuccess: false, count: 0 }),
    ).toBe("error");
    expect(
      listSurface({ loading: false, failed: false, hasSuccess: true, count: 0 }),
    ).toBe("empty");
    expect(
      listSurface({ loading: false, failed: true, hasSuccess: true, count: 2 }),
    ).toBe("ready");
  });

  it("曲线失败不是没有曲线，详情未成功时不判断空", () => {
    expect(
      curveSurface({ detailVisible: false, curveFailed: false, sampleCount: 0 }),
    ).toBe("hidden");
    expect(
      curveSurface({ detailVisible: true, curveFailed: true, sampleCount: 0 }),
    ).toBe("error");
    expect(
      curveSurface({ detailVisible: true, curveFailed: false, sampleCount: 0 }),
    ).toBe("empty");
    expect(
      curveSurface({ detailVisible: true, curveFailed: true, sampleCount: 4 }),
    ).toBe("chart");
    expect(eventSurface({ detailVisible: false, eventCount: 0 })).toBe("hidden");
    expect(eventSurface({ detailVisible: true, eventCount: 0 })).toBe("empty");
    expect(
      detailHeadline({
        loadingWithoutData: true,
        failedWithoutData: false,
        hasCurve: false,
        curveFailed: false,
      }),
    ).toBe("loading");
    expect(
      detailHeadline({
        loadingWithoutData: false,
        failedWithoutData: false,
        hasCurve: false,
        curveFailed: true,
      }),
    ).toBe("curve-error");
    expect(
      detailHeadline({
        loadingWithoutData: false,
        failedWithoutData: false,
        hasCurve: false,
        curveFailed: false,
      }),
    ).toBe("no-curve");
  });

  it("第一次失败后的重试只留骨架，不把旧错误条一起留下", () => {
    expect(
      showInitialError({ loading: true, hasSuccess: false, hasError: true }),
    ).toBe(false);
    expect(
      showInitialError({ loading: false, hasSuccess: false, hasError: true }),
    ).toBe(true);
    expect(
      showInitialError({ loading: true, hasSuccess: true, hasError: true }),
    ).toBe(true);
    expect(
      showInitialError({ loading: false, hasSuccess: true, hasError: false }),
    ).toBe(false);
  });

  it("身份失效后不再沿用上一屏", () => {
    expect(isRevokedRead(401)).toBe(true);
    expect(isRevokedRead(403)).toBe(true);
    expect(isRevokedRead(409)).toBe(true);
    expect(isRevokedRead(500)).toBe(false);
    expect(isRevokedRead(200)).toBe(false);
  });

  it("viewer 调用烘焙与库存写接口仍被拒绝", () => {
    expect(decideWriteApiAccess("viewer", "roast_issue")).toBe("deny");
    expect(decideWriteApiAccess("viewer", "roast_return")).toBe("deny");
    expect(decideWriteApiAccess("viewer", "finish_roast")).toBe("deny");
    expect(decideWriteApiAccess("viewer", "inventory_release")).toBe("deny");
    expect(decideWriteApiAccess("roaster", "roast_issue")).toBe("allow");
  });
});

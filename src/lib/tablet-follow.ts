import type { StudioRole } from "@/lib/studio-roles";

/** 定时刷新间隔。这是轮询，不是实时通道。 */
export const TABLET_POLL_MS = 15_000;

/** 超过约 3 个周期没有成功响应，视为数据过期。 */
export const TABLET_STALE_MS = 45_000;

export const TABLET_READ_GETS = [
  "/api/roast-batches",
  "/api/green-bean-lots",
  "/api/roasted-lots",
  "/api/inventory/movements",
  "/api/studio/active",
  "/api/studio/memberships",
  "/api/studio/sync",
] as const;

export const TABLET_IN_PROGRESS = ["ready", "roasting"] as const;

const ROLES: readonly StudioRole[] = ["owner", "manager", "roaster", "sales", "viewer"];

export function isStudioRoleValue(value: unknown): value is StudioRole {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function isTabletReadGet(url: string) {
  const path = url.split("?")[0] ?? url;
  if ((TABLET_READ_GETS as readonly string[]).includes(path)) return true;
  return /^\/api\/roast-batches\/[^/]+$/.test(path) ||
    /^\/api\/roast-batches\/[^/]+\/curve$/.test(path);
}

export function isStaleSnapshot(lastSuccessAt: string | null, nowMs: number) {
  if (!lastSuccessAt) return false;
  const then = Date.parse(lastSuccessAt);
  if (Number.isNaN(then)) return true;
  return nowMs - then > TABLET_STALE_MS;
}

export function latestSampleReading(
  samples: Array<{ tSeconds?: number; btC?: number | null; etC?: number | null }> | null | undefined,
) {
  if (!samples?.length) return null;
  const last = samples[samples.length - 1];
  if (!last || (last.btC == null && last.etC == null)) return null;
  return {
    tSeconds: last.tSeconds ?? null,
    btC: last.btC ?? null,
    etC: last.etC ?? null,
  };
}

export function partitionBatches<T extends { status: string; updatedAt: string }>(rows: T[]) {
  const inProgress = rows.filter((row) =>
    (TABLET_IN_PROGRESS as readonly string[]).includes(row.status),
  );
  const history = rows.filter(
    (row) => !(TABLET_IN_PROGRESS as readonly string[]).includes(row.status),
  );
  const byUpdated = (a: T, b: T) =>
    Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  return {
    inProgress: [...inProgress].sort(byUpdated),
    history: [...history].sort(byUpdated),
  };
}

/** 界面时间固定用北京时间，不跟浏览器或截图机器的本地时区。 */
export const TABLET_TIME_ZONE = "Asia/Shanghai";

export function formatTabletTime(value: string | null): string {
  if (!value) return "尚无";
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) return "无法解析";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: TABLET_TIME_ZONE,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(ms));
}

/**
 * 没有成功读过时，加载和失败都不能显示空数据。
 * 已经成功过再失败，仍按上次的条数显示。
 */
/** 401/403/409 不能沿用上一屏数据。普通网络失败才允许保留。 */
export function isRevokedRead(status: number): boolean {
  return status === 401 || status === 403 || status === 409;
}

/**
 * 第一次还没成功时，重试中的骨架优先于上一轮错误条。
 * 已经成功过的页面仍可同时看到上次数据和这次失败。
 */
export function showInitialError(input: {
  loading: boolean;
  hasSuccess: boolean;
  hasError: boolean;
}): boolean {
  if (!input.hasError) return false;
  if (!input.hasSuccess && input.loading) return false;
  return true;
}

export function listSurface(input: {
  loading: boolean;
  failed: boolean;
  hasSuccess: boolean;
  count: number;
}): "loading" | "error" | "empty" | "ready" {
  if (!input.hasSuccess && input.loading) return "loading";
  if (!input.hasSuccess && input.failed) return "error";
  if (input.hasSuccess && input.count === 0) return "empty";
  if (input.hasSuccess) return "ready";
  return "loading";
}

/** 详情还没成功时不判断曲线空不空；接口失败不等于没有曲线。 */
export function curveSurface(input: {
  detailVisible: boolean;
  curveFailed: boolean;
  sampleCount: number;
}): "hidden" | "error" | "empty" | "chart" {
  if (!input.detailVisible) return "hidden";
  if (input.sampleCount > 0) return "chart";
  if (input.curveFailed) return "error";
  return "empty";
}

export function eventSurface(input: {
  detailVisible: boolean;
  eventCount: number;
}): "hidden" | "empty" | "list" {
  if (!input.detailVisible) return "hidden";
  if (input.eventCount === 0) return "empty";
  return "list";
}

export function detailHeadline(input: {
  loadingWithoutData: boolean;
  failedWithoutData: boolean;
  hasCurve: boolean;
  curveFailed: boolean;
}): "loading" | "failed" | "curve" | "curve-error" | "curve-kept" | "no-curve" {
  if (input.loadingWithoutData) return "loading";
  if (input.failedWithoutData) return "failed";
  if (input.curveFailed && input.hasCurve) return "curve-kept";
  if (input.curveFailed) return "curve-error";
  if (input.hasCurve) return "curve";
  return "no-curve";
}

export function newestUpdatedAt(values: Array<string | null | undefined>) {
  let best: string | null = null;
  let bestMs = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    if (!value) continue;
    const ms = Date.parse(value);
    if (Number.isNaN(ms) || ms < bestMs) continue;
    best = value;
    bestMs = ms;
  }
  return best;
}

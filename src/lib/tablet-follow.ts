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

const ROLES: readonly StudioRole[] = ["owner", "manager", "roaster", "viewer"];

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

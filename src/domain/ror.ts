import { err, ok, type Result } from "./result";
import type { RoRConfig, RoRPoint, RoastSample } from "./types";

type BtPoint = { tSeconds: number; btC: number };

function extractBtPoints(samples: RoastSample[]): BtPoint[] {
  return samples
    .filter(
      (s): s is RoastSample & { btC: number } =>
        s.btC !== null && Number.isFinite(s.btC) && Number.isFinite(s.tSeconds),
    )
    .map((s) => ({ tSeconds: s.tSeconds, btC: s.btC }));
}

function linearRegression(points: BtPoint[]): {
  slope: number;
  residualRmsC: number;
} | null {
  const n = points.length;
  if (n < 2) return null;

  let sumT = 0;
  let sumY = 0;
  let sumTT = 0;
  let sumTY = 0;
  for (const p of points) {
    sumT += p.tSeconds;
    sumY += p.btC;
    sumTT += p.tSeconds * p.tSeconds;
    sumTY += p.tSeconds * p.btC;
  }
  const denom = n * sumTT - sumT * sumT;
  if (Math.abs(denom) < 1e-12) return null;
  const slope = (n * sumTY - sumT * sumY) / denom;
  const intercept = (sumY - slope * sumT) / n;

  let sumSq = 0;
  for (const p of points) {
    const pred = intercept + slope * p.tSeconds;
    const d = p.btC - pred;
    sumSq += d * d;
  }
  return { slope, residualRmsC: Math.sqrt(sumSq / n) };
}

function hasLargeGap(points: BtPoint[], maxGapSeconds: number): boolean {
  for (let i = 1; i < points.length; i += 1) {
    if (points[i].tSeconds - points[i - 1].tSeconds > maxGapSeconds) {
      return true;
    }
  }
  return false;
}

function windowPoints(
  points: BtPoint[],
  centerT: number,
  config: RoRConfig,
): BtPoint[] {
  if (config.mode === "live_causal") {
    const start = centerT - config.windowSeconds;
    return points.filter((p) => p.tSeconds >= start && p.tSeconds <= centerT);
  }
  const half = config.windowSeconds / 2;
  return points.filter(
    (p) => p.tSeconds >= centerT - half && p.tSeconds <= centerT + half,
  );
}

/**
 * 默认：滑动窗口局部线性回归，RoR 单位 °C/min。
 * 数据不足或不跨缺口时返回 null 点，不填 0。
 */
export function calculateRoR(
  samples: RoastSample[],
  config: RoRConfig,
): Result<RoRPoint[]> {
  if (samples.length === 0) {
    return err("INSUFFICIENT_DATA", "样本为空，无法计算 RoR");
  }
  if (config.windowSeconds <= 0 || config.minPoints < 2) {
    return err("INVALID_INPUT", "RoR 窗口参数无效");
  }

  const points = extractBtPoints(samples);
  if (points.length < config.minPoints) {
    return err("INSUFFICIENT_DATA", "有效 BT 点数不足以计算 RoR");
  }

  for (let i = 1; i < points.length; i += 1) {
    if (points[i].tSeconds < points[i - 1].tSeconds) {
      return err("TIME_NOT_MONOTONIC", "BT 时间序列非单调递增");
    }
    if (points[i].tSeconds === points[i - 1].tSeconds) {
      return err("DUPLICATE_TIMESTAMP", "存在重复时间戳，请先确认导入策略");
    }
  }

  if (config.method === "two_point") {
    const result: RoRPoint[] = [{
      tSeconds: points[0].tSeconds,
      valueCPerMin: null,
      sampleCount: 1,
      coverageSeconds: 0,
      residualRmsC: null,
      quality: "insufficient_data",
    }];
    for (let i = 1; i < points.length; i += 1) {
      const dt = points[i].tSeconds - points[i - 1].tSeconds;
      if (dt > config.maxGapSeconds) {
        result.push({
          tSeconds: points[i].tSeconds,
          valueCPerMin: null,
          sampleCount: 2,
          coverageSeconds: dt,
          residualRmsC: null,
          quality: "gap",
        });
        continue;
      }
      result.push({
        tSeconds: points[i].tSeconds,
        valueCPerMin: ((points[i].btC - points[i - 1].btC) / dt) * 60,
        sampleCount: 2,
        coverageSeconds: dt,
        residualRmsC: null,
        quality: "valid",
      });
    }
    return ok(result);
  }

  const result: RoRPoint[] = [];
  for (const center of points) {
    const win = windowPoints(points, center.tSeconds, config);
    const coverage =
      win.length >= 2
        ? win[win.length - 1].tSeconds - win[0].tSeconds
        : 0;

    if (
      win.length < config.minPoints ||
      coverage < config.windowSeconds * config.minCoverageRatio
    ) {
      result.push({
        tSeconds: center.tSeconds,
        valueCPerMin: null,
        sampleCount: win.length,
        coverageSeconds: coverage,
        residualRmsC: null,
        quality: "insufficient_data",
      });
      continue;
    }

    if (hasLargeGap(win, config.maxGapSeconds)) {
      result.push({
        tSeconds: center.tSeconds,
        valueCPerMin: null,
        sampleCount: win.length,
        coverageSeconds: coverage,
        residualRmsC: null,
        quality: "gap",
      });
      continue;
    }

    const fit = linearRegression(win);
    if (!fit) {
      result.push({
        tSeconds: center.tSeconds,
        valueCPerMin: null,
        sampleCount: win.length,
        coverageSeconds: coverage,
        residualRmsC: null,
        quality: "insufficient_data",
      });
      continue;
    }

    result.push({
      tSeconds: center.tSeconds,
      valueCPerMin: fit.slope * 60,
      sampleCount: win.length,
      coverageSeconds: coverage,
      residualRmsC: fit.residualRmsC,
      quality: "valid",
    });
  }

  return ok(result);
}

export const DEFAULT_ROR_CONFIG: RoRConfig = {
  method: "rolling_linear_regression",
  windowSeconds: 30,
  minPoints: 5,
  minCoverageRatio: 0.7,
  maxGapSeconds: 5,
  mode: "offline_centered",
  algorithmVersion: "ror-llr-v1",
};

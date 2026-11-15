import { err, ok, type Result } from "./result";
import type { RoastSample, SampleQualityFlag } from "./types";

export const CURVE_VALIDATION_ALGORITHM_VERSION = "curve-validation-v1";

export type CurveValidationConfig = {
  maxGapSeconds: number;
  spikeDeltaC: number;
  minTempC: number;
  maxTempC: number;
};

export const DEFAULT_CURVE_VALIDATION_CONFIG: CurveValidationConfig = {
  maxGapSeconds: 5,
  spikeDeltaC: 25,
  minTempC: 0,
  maxTempC: 320,
};

export type CurveValidationReport = {
  algorithmVersion: string;
  totalRows: number;
  validSampleCount: number;
  flaggedSampleCount: number;
  excludedRowCount: number;
  exclusionReasons: Record<string, number>;
  flagCounts: Partial<Record<SampleQualityFlag, number>>;
  samplingIntervalMedianSeconds: number | null;
  hasLargeGaps: boolean;
  qualityLabel: "good" | "gaps" | "probe_suspect" | "events_pending" | "poor";
  notes: string[];
};

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1]! + sorted[mid]!) / 2
    : sorted[mid]!;
}

function bump(
  map: Partial<Record<SampleQualityFlag, number>>,
  flag: SampleQualityFlag,
) {
  map[flag] = (map[flag] ?? 0) + 1;
}

/**
 * 导入校验：标记质量问题，不删除原始点；大缺口/尖峰仅打标。
 */
export function validateCurveSamples(
  samples: RoastSample[],
  config: CurveValidationConfig = DEFAULT_CURVE_VALIDATION_CONFIG,
  options?: { totalSourceRows?: number; excludedRowCount?: number; exclusionReasons?: Record<string, number> },
): Result<CurveValidationReport> {
  if (!samples.length) {
    return err("INSUFFICIENT_DATA", "无有效采样点");
  }

  const flagCounts: Partial<Record<SampleQualityFlag, number>> = {};
  const intervals: number[] = [];
  let flaggedSampleCount = 0;
  let hasLargeGaps = false;
  let probeSuspect = false;

  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i]!;
    const flags = new Set<SampleQualityFlag>(s.qualityFlags);

    if (s.btC === null) flags.add("missing_bt");
    if (s.etC === null) flags.add("missing_et");

    if (i > 0) {
      const prev = samples[i - 1]!;
      const dt = s.tSeconds - prev.tSeconds;
      if (dt < 0) flags.add("non_monotonic_time");
      if (dt === 0) flags.add("duplicate_timestamp");
      if (dt > 0) intervals.push(dt);
      if (dt > config.maxGapSeconds) {
        flags.add("large_time_gap");
        hasLargeGaps = true;
      }
      if (
        s.btC !== null &&
        prev.btC !== null &&
        Math.abs(s.btC - prev.btC) > config.spikeDeltaC &&
        dt > 0 &&
        dt <= config.maxGapSeconds
      ) {
        flags.add("suspected_spike");
        probeSuspect = true;
      }
    }

    if (s.btC !== null && (s.btC < config.minTempC || s.btC > config.maxTempC)) {
      flags.add("out_of_range");
      probeSuspect = true;
    }
    if (s.etC !== null && (s.etC < config.minTempC || s.etC > config.maxTempC)) {
      flags.add("out_of_range");
      probeSuspect = true;
    }

    s.qualityFlags = [...flags];
    if (flags.size > 0) {
      flaggedSampleCount += 1;
      for (const f of flags) bump(flagCounts, f);
    }
  }

  const notes: string[] = [];
  if (hasLargeGaps) notes.push("存在超过允许阈值的时间缺口，RoR 不得跨缺口插值");
  if (probeSuspect) notes.push("存在疑似探针尖峰或超范围读数，已标记未删除");
  if ((flagCounts.duplicate_timestamp ?? 0) > 0) {
    notes.push("存在重复时间戳：须用户确认合并策略后再用于比较");
  }

  let qualityLabel: CurveValidationReport["qualityLabel"] = "good";
  if (flaggedSampleCount > samples.length * 0.35 || (flagCounts.non_monotonic_time ?? 0) > 0) {
    qualityLabel = "poor";
  } else if (probeSuspect) {
    qualityLabel = "probe_suspect";
  } else if (hasLargeGaps) {
    qualityLabel = "gaps";
  }

  return ok({
    algorithmVersion: CURVE_VALIDATION_ALGORITHM_VERSION,
    totalRows: options?.totalSourceRows ?? samples.length,
    validSampleCount: samples.length,
    flaggedSampleCount,
    excludedRowCount: options?.excludedRowCount ?? 0,
    exclusionReasons: options?.exclusionReasons ?? {},
    flagCounts,
    samplingIntervalMedianSeconds: median(intervals),
    hasLargeGaps,
    qualityLabel,
    notes,
  });
}

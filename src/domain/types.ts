/** 数量统一以整数克存储；显示层可切换 g/kg */

export type QualityStatus =
  | "pending"
  | "released"
  | "retest"
  | "quarantined"
  | "rejected";

export type InventoryBalanceView = {
  onHandGrams: number;
  releasedQty: number;
  pendingQty: number;
  quarantinedQty: number;
  rejectedQty: number;
  reservedQty: number;
};

export type RoastSample = {
  tSeconds: number;
  btC: number | null;
  etC: number | null;
  gasValue?: number | null;
  gasUnit?: string | null;
  airflowValue?: number | null;
  airflowUnit?: string | null;
  sourceRow: number;
  qualityFlags: SampleQualityFlag[];
};

export type SampleQualityFlag =
  | "missing_bt"
  | "missing_et"
  | "duplicate_timestamp"
  | "non_monotonic_time"
  | "large_time_gap"
  | "suspected_spike"
  | "out_of_range"
  | "unit_uncertain"
  | "interpolated";

export type RoRConfig = {
  method: "two_point" | "rolling_linear_regression";
  windowSeconds: number;
  minPoints: number;
  minCoverageRatio: number;
  maxGapSeconds: number;
  mode: "live_causal" | "offline_centered";
  algorithmVersion: string;
};

export type RoRPoint = {
  tSeconds: number;
  valueCPerMin: number | null;
  sampleCount: number;
  coverageSeconds: number;
  residualRmsC: number | null;
  quality: "valid" | "insufficient_data" | "gap" | "suspected_noise";
};

export type RoastEventType =
  | "charge"
  | "tp"
  | "yellow"
  | "fcs"
  | "fce"
  | "drop";

export type RoastEvent = {
  type: RoastEventType;
  tSeconds: number;
  temperatureC?: number | null;
  source: "manual" | "imported" | "algorithm_suggested" | "machine_signal";
};

export type PhaseMetrics = {
  totalSeconds: number;
  dryingSeconds: number | null;
  maillardSeconds: number | null;
  developmentSeconds: number | null;
  dryingRatioPercent: number | null;
  maillardRatioPercent: number | null;
  developmentRatioPercent: number | null;
  dtrPercent: number | null;
  algorithmVersion: string;
};

export type Metric<T> = {
  value: T;
  unit: string;
  algorithmVersion: string;
  quality: "valid" | "insufficient_data" | "warning";
  notes?: string[];
};

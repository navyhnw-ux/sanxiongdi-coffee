import { err, ok, type Result } from "./result";
import type { Metric, PhaseMetrics, RoastEvent } from "./types";

const PHASE_ALGORITHM_VERSION = "phase-metrics-v1";
const LOSS_ALGORITHM_VERSION = "roast-loss-v1";

export function normalizeTemperature(value: number, from: "C" | "F"): number {
  if (from === "C") return value;
  return ((value - 32) * 5) / 9;
}

export function calculateRoastLossRate(
  greenInputGrams: number,
  roastedOutputGrams: number,
  outputMeasurementStage: "drop" | "cooled" | "screened",
): Result<Metric<number>> {
  if (!Number.isFinite(greenInputGrams) || !Number.isFinite(roastedOutputGrams)) {
    return err("INVALID_INPUT", "重量必须为有限数值");
  }
  if (greenInputGrams <= 0) {
    return err("INVALID_INPUT", "投豆重量必须大于 0");
  }
  if (roastedOutputGrams < 0) {
    return err("NEGATIVE_QUANTITY", "熟豆重量不能为负");
  }

  const warnings: string[] = [];
  if (roastedOutputGrams > greenInputGrams) {
    warnings.push("熟豆重量大于投豆重量，请确认称重口径后再使用结果");
  }

  const stageLabel =
    outputMeasurementStage === "drop"
      ? "下豆口径表观损耗"
      : outputMeasurementStage === "cooled"
        ? "冷却后表观损耗"
        : "筛选后表观损耗";

  const rate =
    ((greenInputGrams - roastedOutputGrams) / greenInputGrams) * 100;

  return ok(
    {
      value: rate,
      unit: "%",
      algorithmVersion: LOSS_ALGORITHM_VERSION,
      quality: warnings.length > 0 ? "warning" : "valid",
      notes: [stageLabel, "分母为实际投入生豆重量，非领料重量"],
    },
    warnings,
  );
}

function getEvent(events: RoastEvent[], type: RoastEvent["type"]) {
  return events.find((e) => e.type === type) ?? null;
}

export function validateRoastEvents(
  events: RoastEvent[],
): Result<{ charge: RoastEvent; drop: RoastEvent }> {
  const charge = getEvent(events, "charge");
  const drop = getEvent(events, "drop");
  if (!charge || !drop) {
    return err("INVALID_EVENT_ORDER", "缺少 Charge 或 Drop 事件");
  }
  if (drop.tSeconds <= charge.tSeconds) {
    return err("INVALID_EVENT_ORDER", "Drop 必须晚于 Charge");
  }

  const ordered: Array<RoastEvent["type"]> = [
    "charge",
    "tp",
    "yellow",
    "fcs",
    "fce",
    "drop",
  ];
  const present = ordered
    .map((t) => getEvent(events, t))
    .filter((e): e is RoastEvent => e !== null);

  for (let i = 1; i < present.length; i += 1) {
    if (present[i].tSeconds < present[i - 1].tSeconds) {
      return err(
        "INVALID_EVENT_ORDER",
        "事件时间顺序不合法",
        { earlier: present[i - 1], later: present[i] },
      );
    }
  }

  return ok({ charge, drop });
}

export function calculatePhaseMetrics(
  events: RoastEvent[],
): Result<PhaseMetrics> {
  const validated = validateRoastEvents(events);
  if (!validated.ok) return validated;

  const { charge, drop } = validated.value;
  const yellow = getEvent(events, "yellow");
  const fcs = getEvent(events, "fcs");

  const totalSeconds = drop.tSeconds - charge.tSeconds;
  const dryingSeconds =
    yellow !== null ? yellow.tSeconds - charge.tSeconds : null;
  const maillardSeconds =
    yellow !== null && fcs !== null ? fcs.tSeconds - yellow.tSeconds : null;
  const developmentSeconds =
    fcs !== null ? drop.tSeconds - fcs.tSeconds : null;

  const ratio = (part: number | null) =>
    part === null ? null : (part / totalSeconds) * 100;

  const dtrPercent =
    fcs !== null ? ((drop.tSeconds - fcs.tSeconds) / totalSeconds) * 100 : null;

  return ok({
    totalSeconds,
    dryingSeconds,
    maillardSeconds,
    developmentSeconds,
    dryingRatioPercent: ratio(dryingSeconds),
    maillardRatioPercent: ratio(maillardSeconds),
    developmentRatioPercent: ratio(developmentSeconds),
    dtrPercent,
    algorithmVersion: PHASE_ALGORITHM_VERSION,
  });
}

import { err, ok, type Result } from "./result";
import type { RoastEvent, RoastSample } from "./types";

export const EVENT_DETECTION_ALGORITHM_VERSION = "event-detect-v1";

/**
 * 算法候选强度（规则标签，非概率、非模型 confidence）。
 * 未经人工确认不得冒充正式事件；TP（回温）≠ Yellow（转黄）。
 */
export type CandidateStrength = "low" | "medium";

export type CandidateRoastEvent = RoastEvent & {
  candidateStrength: CandidateStrength;
  reason: string;
  algorithmVersion: string;
};

/**
 * 仅生成候选：回温点 ≈ Charge 后 BT 局部最低点。不覆盖人工确认事件。
 * 不产出 Yellow；不发明 FCS/Drop。
 */
export function detectCandidateEvents(
  samples: RoastSample[],
  options?: { chargeTSeconds?: number | null; searchWindowSeconds?: number },
): Result<CandidateRoastEvent[]> {
  const withBt = samples.filter(
    (s): s is RoastSample & { btC: number } => s.btC !== null,
  );
  if (withBt.length < 5) {
    return err("INSUFFICIENT_DATA", "有效 BT 不足以建议事件");
  }

  const chargeT = options?.chargeTSeconds ?? withBt[0]!.tSeconds;
  const window = options?.searchWindowSeconds ?? 180;
  const candidates = withBt.filter(
    (s) => s.tSeconds >= chargeT && s.tSeconds <= chargeT + window,
  );
  if (candidates.length < 3) {
    return ok([], ["搜索窗口内点数不足，未建议 TP"]);
  }

  let min = candidates[0]!;
  for (const s of candidates) {
    if (s.btC < min.btC) min = s;
  }

  return ok([
    {
      type: "tp",
      tSeconds: min.tSeconds,
      temperatureC: min.btC,
      source: "algorithm_suggested",
      candidateStrength: "medium",
      algorithmVersion: EVENT_DETECTION_ALGORITHM_VERSION,
      reason: `Charge 后 ${window}s 内 BT 最低点（算法候选 TP≠Yellow，须人工确认）`,
    },
  ]);
}

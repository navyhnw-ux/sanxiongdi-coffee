/** 顾客可见的五个阶段。不含杯测分数、配方或排产。 */
export const PUBLIC_STAGES = ["已下单", "已接单", "排单烘焙", "烘焙完成", "杯测完成"] as const;

export type PublicStage = (typeof PUBLIC_STAGES)[number];

export function stageIndex(stage: PublicStage): number {
  return PUBLIC_STAGES.indexOf(stage);
}

export function nextPublicStage(stage: PublicStage): PublicStage | null {
  const index = stageIndex(stage);
  return PUBLIC_STAGES[index + 1] ?? null;
}

export function isPublicStage(value: unknown): value is PublicStage {
  return typeof value === "string" && (PUBLIC_STAGES as readonly string[]).includes(value);
}

/** 商家确认前，对外仍写待商家确认；确认后只显示阶段名。 */
export function customerHeadline(stage: PublicStage, cancelled: boolean): string {
  if (cancelled) return "已取消";
  if (stage === "已下单") return "待商家确认";
  return stage;
}

export function stageTrack(stage: PublicStage): Array<{ label: PublicStage; reached: boolean }> {
  const current = stageIndex(stage);
  return PUBLIC_STAGES.map((label, index) => ({ label, reached: index <= current }));
}

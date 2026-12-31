export const staffRoleLabels = { owner: "老板", manager: "管理", roaster: "烘豆师", viewer: "只读" } as const;
export const qualityLabels: Record<string, string> = { released: "已放行", pending: "待检", quarantined: "隔离", rejected: "不合格" };
export const modeLabels: Record<string, string> = { single_origin: "单品", pre_roast_blend: "烘焙前拼配", post_roast_blend: "烘焙后拼配", packaging_bom: "包装配方" };
export const versionLabels: Record<string, string> = { draft: "草稿", published: "已发布", archived: "已归档" };
export const weight = (grams: number) => grams >= 1000 ? `${(grams / 1000).toFixed(3).replace(/\.?0+$/, "")} kg` : `${grams} g`;
export function matchesSearch(query: string, ...values: Array<string | null | undefined>) {
  const keyword = query.trim().toLowerCase();
  return !keyword || values.some(value => value?.toLowerCase().includes(keyword));
}
export function parseGrams(value: string) {
  if (!/^\d+$/.test(value.trim())) return null;
  const number = Number(value.trim());
  return Number.isSafeInteger(number) && number > 0 && number <= 10000000 ? number : null;
}

// Recalculate from the absolute deadline after WeChat resumes a suspended page.
export function resendSeconds(deadline: number, now: number) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function weighingFeedback(raw: string | undefined, target: number) {
  if (!raw?.trim()) return "待称量";
  const grams = parseGrams(raw);
  if (grams === null) return "请输入有效的正整数克重";
  const delta = target - grams;
  if (delta === 0) return "已达目标";
  return delta > 0 ? `还需添加 ${delta} g` : `超出目标 ${-delta} g`;
}

export function receiptEstimate(raw: string, cost: string) {
  const grams = parseGrams(raw);
  if (cost === "") return "";
  if (!/^\d+$/.test(cost) || Number(cost) > 10000000) return "单位成本须为 0 至 10000000 的整数";
  if (!grams) return "";
  const cents = grams * Number(cost);
  return `预计采购成本 ¥${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

export const stockQueues = ["全部", "待检", "隔离", "无可用"] as const;
export type StockQueue = typeof stockQueues[number];

export function stockQueue<T extends { pending: number; quarantined: number; available: number }>(
  lots: T[], queue: StockQueue,
): T[] {
  if (queue === "全部") return lots;
  return lots.filter(lot => queue === "待检" ? lot.pending > 0
    : queue === "隔离" ? lot.quarantined > 0 : lot.available <= 0);
}

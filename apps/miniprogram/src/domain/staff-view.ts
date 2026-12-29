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

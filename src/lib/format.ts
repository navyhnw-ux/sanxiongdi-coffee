/** 内部始终为整数克；显示层可切换单位 */

export type WeightDisplayUnit = "g" | "kg";

export function formatWeightGrams(
  grams: number,
  unit: WeightDisplayUnit = "kg",
  fractionDigits = 2,
): string {
  if (unit === "g") {
    return `${grams.toLocaleString("zh-CN")} g`;
  }
  return `${(grams / 1000).toFixed(fractionDigits)} kg`;
}

export function formatDateZh(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

export function formatTimeZh(iso: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

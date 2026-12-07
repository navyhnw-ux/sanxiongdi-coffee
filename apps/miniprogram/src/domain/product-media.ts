export type MediaSlot = "pack" | "bean" | "cup";

export type ProductFrame = {
  slot: MediaSlot;
  label: string;
  /** 只有 Codex 登记过的安全路径才会出现。没有路径就不是实拍。 */
  src?: string;
};

const LABELS: Record<MediaSlot, string> = {
  pack: "包装",
  bean: "熟豆",
  cup: "杯测",
};

/**
 * 48 张官网图到位后，只在这里按豆单 id 填相对路径或 https 地址。
 * 2026-12-07 查过：Issue #18 评论 7479850462 仍要求 Codex 先推送映射；
 * PR #23 没有图片清单；coffee-beans-website 的 codex/gallery-seasonal-batch
 * （eb0bc41）catalog-data.js 只给耶加雪菲一张 media，没有包装/熟豆/杯测分槽。
 * 因此这里保持为空，不把那一张图当成三种实拍。
 */
const PRODUCT_MEDIA: Record<string, Partial<Record<MediaSlot, string>>> = {};

function safeSource(src: string | undefined): string | undefined {
  if (!src) return undefined;
  const value = src.trim();
  if (value.startsWith("/assets/mp/") && !value.includes("..")) return value;
  if (/^https:\/\/[a-z0-9.-]+\//i.test(value)) return value;
  return undefined;
}

export function productFrames(productKey: string): ProductFrame[] {
  const registered = PRODUCT_MEDIA[productKey] ?? {};
  return (Object.keys(LABELS) as MediaSlot[]).map((slot) => {
    const src = safeSource(registered[slot]);
    return src ? { slot, label: LABELS[slot], src } : { slot, label: LABELS[slot] };
  });
}

export function retryLeavesOrderUnconfirmed(detail: string): string {
  const extra = detail.trim();
  return extra
    ? `还不能确认是否已经建单。请先到订单列表核对，不要改商品后再提交。${extra}`
    : "还不能确认是否已经建单。请先到订单列表核对，不要改商品后再提交。";
}

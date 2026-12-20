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

// Verified against the website manifest at 4b943b0. All assets are visual illustrations.
const PRODUCT_MEDIA: Record<string, Partial<Record<MediaSlot, string>>> = {
  "ethiopia_sidama": {
    "pack": "/assets/mp/sidamo-packaging.webp",
    "bean": "/assets/mp/sidamo-beans.webp",
    "cup": "/assets/mp/sidamo-cupping.webp"
  },
  "ethiopia_yirgacheffe": {
    "pack": "/assets/mp/yirgacheffe-packaging.webp",
    "bean": "/assets/mp/yirgacheffe-beans.webp",
    "cup": "/assets/mp/yirgacheffe-cupping.webp"
  },
  "kenya_nyeri": {
    "pack": "/assets/mp/nyeri-packaging.webp",
    "bean": "/assets/mp/nyeri-beans.webp",
    "cup": "/assets/mp/nyeri-cupping.webp"
  },
  "rwanda_nyamasheke": {
    "pack": "/assets/mp/nyamasheke-packaging.webp",
    "bean": "/assets/mp/nyamasheke-beans.webp",
    "cup": "/assets/mp/nyamasheke-cupping.webp"
  },
  "colombia_huila": {
    "pack": "/assets/mp/huila-packaging.webp",
    "bean": "/assets/mp/huila-beans.webp",
    "cup": "/assets/mp/huila-cupping.webp"
  },
  "guatemala_antigua": {
    "pack": "/assets/mp/antigua-packaging.webp",
    "bean": "/assets/mp/antigua-beans.webp",
    "cup": "/assets/mp/antigua-cupping.webp"
  },
  "costarica_tarrazu": {
    "pack": "/assets/mp/tarrazu-packaging.webp",
    "bean": "/assets/mp/tarrazu-beans.webp",
    "cup": "/assets/mp/tarrazu-cupping.webp"
  },
  "brazil_cerrado": {
    "pack": "/assets/mp/cerrado-packaging.webp",
    "bean": "/assets/mp/cerrado-beans.webp",
    "cup": "/assets/mp/cerrado-cupping.webp"
  },
  "indonesia_sumatra": {
    "pack": "/assets/mp/sumatra-packaging.webp",
    "bean": "/assets/mp/sumatra-beans.webp",
    "cup": "/assets/mp/sumatra-cupping.webp"
  },
  "china_baoshan": {
    "pack": "/assets/mp/baoshan-packaging.webp",
    "bean": "/assets/mp/baoshan-beans.webp",
    "cup": "/assets/mp/baoshan-cupping.webp"
  },
  "rock_blend_1": {
    "pack": "/assets/mp/rock-blend-1-packaging.webp",
    "bean": "/assets/mp/rock-blend-1-beans.webp",
    "cup": "/assets/mp/rock-blend-1-cupping.webp"
  },
  "rock_blend_2": {
    "pack": "/assets/mp/rock-blend-2-packaging.webp",
    "bean": "/assets/mp/rock-blend-2-beans.webp",
    "cup": "/assets/mp/rock-blend-2-cupping.webp"
  },
  "spark_blend": {
    "pack": "/assets/mp/spark-blend-packaging.webp",
    "bean": "/assets/mp/spark-blend-beans.webp",
    "cup": "/assets/mp/spark-blend-cupping.webp"
  },
  "kitano_blend": {
    "pack": "/assets/mp/northfield-blend-packaging.webp",
    "bean": "/assets/mp/northfield-blend-beans.webp",
    "cup": "/assets/mp/northfield-blend-cupping.webp"
  },
  "morning_blend": {
    "pack": "/assets/mp/morning-blend-packaging.webp",
    "bean": "/assets/mp/morning-blend-beans.webp",
    "cup": "/assets/mp/morning-blend-cupping.webp"
  },
  "deep_alley_blend": {
    "pack": "/assets/mp/deep-lane-blend-packaging.webp",
    "bean": "/assets/mp/deep-lane-blend-beans.webp",
    "cup": "/assets/mp/deep-lane-blend-cupping.webp"
  }
};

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

/** Only reviewed releases receive a media root. Never use a URL supplied by a QR code. */
export function detailGallery(id: string, root: string | undefined): string[] {
  if (!root || !/^https:\/\/[a-z0-9.-]+\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(root)) return [];
  if (!["rock_blend_1", "rock_blend_2", "spark_blend", "kitano_blend", "ethiopia_sidama",
    "ethiopia_yirgacheffe", "blind_box"].includes(id)) return [];
  return Array.from({ length: 6 }, (_, index) => root + "/" + id + "/0" + (index + 1) + ".webp");
}

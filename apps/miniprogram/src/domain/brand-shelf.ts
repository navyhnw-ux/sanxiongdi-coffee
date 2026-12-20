import { formatCnyMinor, hasConfirmedPrice } from "./money";

/**
 * 品牌豆单与店铺在售 SKU 分开。
 * 官方菜单价来自仓库《产品售价清单》；品牌站条目只保留已发布的名称、产地、处理法、风味文案，不含价格。
 * 拼配不写组分和配比。缺字段保持空白，由界面写「待确认」。
 */
export type BeanKind = "blend" | "single" | "blind_box";
export type BrandSource = "official-menu" | "brand-site";
export type Offer = "sellable" | "menu_unmapped" | "candidate" | "server_extra";

export type OfficialPrice = {
  grams: number;
  unitLabel: "袋" | "盒";
  label: string;
  priceMinor: number;
};

export type BrandEntry = {
  id: string;
  name: string;
  nameEn: string;
  kind: BeanKind;
  source: BrandSource;
  roastLabel?: string;
  origin?: string;
  process?: string;
  flavors: readonly string[];
  publishedIntro?: string;
  publishedSpec?: string;
  officialPrices?: readonly OfficialPrice[];
};

export type ServerCatalogItem = {
  productId: string;
  name: string;
  nameEn?: string;
  bakeLevel?: string;
  priceFromText?: string;
  priceKind?: string;
  availability?: "in_stock" | "out_of_stock";
};

export type PriceViewer = {
  b2bStatus?: string;
};

export type ShelfRow = {
  id: string;
  name: string;
  nameEn?: string;
  kind: BeanKind | "server";
  source: BrandSource | "server";
  roastLabel?: string;
  origin?: string;
  process?: string;
  flavors: readonly string[];
  publishedIntro?: string;
  publishedSpec?: string;
  officialPrices: readonly OfficialPrice[];
  offer: Offer;
  serverProductId?: string;
  serverPriceText?: string;
  serverBakeLevel?: string;
  availability?: "in_stock" | "out_of_stock";
  priceKind?: string;
  hidePrice: boolean;
  purchaseBlock?: string;
};

const bag = (grams: 227 | 454 | 908, priceMinor: number): OfficialPrice => ({
  grams,
  unitLabel: "袋",
  label: `${grams}g`,
  priceMinor,
});

export const DRINK_GUIDANCE = "建议养豆 7-14 天以达最佳风味。这是饮用建议，不是承诺的可饮日期，也不是烘焙参数。";

export const BLIND_BOX_NOTE = "由烘焙师于当日现烘豆中随机抽取 4 款不同风味，不是自选组合，也不是四选一。不公开具体组合。";

export const BRAND_ENTRIES: readonly BrandEntry[] = [
  {
    id: "rock_blend_1",
    name: "经济 · 岩石拼配 1",
    nameEn: "Rock Blend 1",
    kind: "blend",
    source: "official-menu",
    roastLabel: "中深烘",
    officialPrices: [bag(227, 4580), bag(454, 6600), bag(908, 10800)],
    flavors: [],
  },
  {
    id: "rock_blend_2",
    name: "经济 · 岩石拼配 2",
    nameEn: "Rock Blend 2",
    kind: "blend",
    source: "official-menu",
    roastLabel: "中深烘",
    officialPrices: [bag(227, 4580), bag(454, 6600), bag(908, 10800)],
    flavors: [],
  },
  {
    id: "spark_blend",
    name: "经典 · 星火拼配",
    nameEn: "Spark Blend",
    kind: "blend",
    source: "official-menu",
    roastLabel: "标准深烘",
    officialPrices: [bag(227, 5280), bag(454, 7650), bag(908, 12500)],
    flavors: [],
  },
  {
    id: "kitano_blend",
    name: "精品 · 北野拼配",
    nameEn: "Kitano Blend",
    kind: "blend",
    source: "official-menu",
    roastLabel: "黄金中烘",
    officialPrices: [bag(227, 5280), bag(454, 7650), bag(908, 12500)],
    flavors: [],
  },
  {
    id: "ethiopia_sidama",
    name: "应季 · 埃塞西达摩",
    nameEn: "Ethiopia Sidama",
    kind: "single",
    source: "official-menu",
    roastLabel: "中浅烘",
    origin: "埃塞俄比亚 · 西达摩",
    officialPrices: [bag(227, 5880), bag(454, 8400), bag(908, 13800)],
    flavors: [],
  },
  {
    id: "ethiopia_yirgacheffe",
    name: "应季 · 埃塞耶加雪菲",
    nameEn: "Ethiopia Yirgacheffe",
    kind: "single",
    source: "official-menu",
    roastLabel: "浅烘焙",
    origin: "埃塞俄比亚 · 盖德奥产区",
    process: "水洗",
    officialPrices: [bag(227, 5880), bag(454, 8400), bag(908, 13500)],
    flavors: ["茉莉花", "柠檬柑橘", "伯爵红茶"],
  },
  {
    id: "blind_box",
    name: "18g×4 随机风味盲盒",
    nameEn: "Random flavor box",
    kind: "blind_box",
    source: "official-menu",
    publishedIntro: BLIND_BOX_NOTE,
    officialPrices: [{ grams: 72, unitLabel: "盒", label: "18g×4", priceMinor: 1990 }],
    flavors: [],
  },
  {
    id: "morning_blend",
    name: "晨光拼配",
    nameEn: "Morning Blend",
    kind: "blend",
    source: "brand-site",
    flavors: ["果香", "清甜"],
    publishedIntro: "选品方向，不是杯测记录，也没有配方。",
  },
  {
    id: "deep_alley_blend",
    name: "深巷拼配",
    nameEn: "Deep Alley Blend",
    kind: "blend",
    source: "brand-site",
    flavors: ["可可", "坚果"],
    publishedIntro: "选品方向，不是杯测记录，也没有配方。",
  },
  { id: "kenya_nyeri", name: "肯尼亚涅里", nameEn: "Kenya Nyeri", kind: "single", source: "brand-site", origin: "肯尼亚 · 涅里", flavors: [] },
  { id: "rwanda_nyamasheke", name: "卢旺达尼亚马谢凯", nameEn: "Rwanda Nyamasheke", kind: "single", source: "brand-site", origin: "卢旺达 · 尼亚马谢凯", flavors: [] },
  { id: "colombia_huila", name: "哥伦比亚乌伊拉", nameEn: "Colombia Huila", kind: "single", source: "brand-site", origin: "哥伦比亚 · 乌伊拉", flavors: [] },
  { id: "guatemala_antigua", name: "危地马拉安提瓜", nameEn: "Guatemala Antigua", kind: "single", source: "brand-site", origin: "危地马拉 · 安提瓜", flavors: [] },
  { id: "costarica_tarrazu", name: "哥斯达黎加塔拉珠", nameEn: "Costa Rica Tarrazu", kind: "single", source: "brand-site", origin: "哥斯达黎加 · 塔拉珠", flavors: [] },
  { id: "brazil_cerrado", name: "巴西喜拉多", nameEn: "Brazil Cerrado", kind: "single", source: "brand-site", origin: "巴西 · 喜拉多", flavors: [] },
  { id: "indonesia_sumatra", name: "印度尼西亚苏门答腊", nameEn: "Indonesia Sumatra", kind: "single", source: "brand-site", origin: "印度尼西亚 · 苏门答腊", flavors: [] },
  { id: "china_baoshan", name: "中国云南保山", nameEn: "Yunnan Baoshan", kind: "single", source: "brand-site", origin: "中国 · 云南保山", flavors: [] },
];

export function isB2BViewer(viewer: PriceViewer | null | undefined): boolean {
  const status = viewer?.b2bStatus ?? "none";
  return status === "pending" || status === "active";
}

export function findBrandEntry(id: string): BrandEntry | undefined {
  return activeCatalog.find((item) => item.id === id);
}

/** 保留旧链接的 id 参数，禁止它覆盖豆单链接中的身份。 */
export function resolveShelfProductId(shelfId: string, productId: string): string | undefined {
  const expected = !shelfId ? productId
    : shelfId.startsWith("server:") ? shelfId.slice("server:".length)
      : findBrandEntry(shelfId)?.id;
  if (!expected || (productId && expected !== productId)) return undefined;
  return findBrandEntry(expected)?.source === "brand-site" ? undefined : expected;
}

function priceHidden(item: ServerCatalogItem | undefined, viewer: PriceViewer | null): boolean {
  if (!item) return false;
  if (item.priceKind === "b2b" && !isB2BViewer(viewer)) return true;
  return false;
}

function toRow(brand: BrandEntry, match: ServerCatalogItem | undefined, viewer: PriceViewer | null): ShelfRow {
  const hidePrice = priceHidden(match, viewer);
  const sellable = hasConfirmedPrice(match?.priceFromText) && !hidePrice;
  const offer: Offer = sellable ? "sellable" : brand.source === "official-menu" ? "menu_unmapped" : "candidate";
  let purchaseBlock: string | undefined;
  if (!match) {
    purchaseBlock = brand.source === "official-menu"
      ? "官方菜单已确认，当前店铺未开售，不能下单。"
      : "选品中，未定价，不能下单。";
  } else if (hidePrice) {
    purchaseBlock = "这是专属价格，当前账号不能查看或购买。";
  } else if (!sellable) {
    purchaseBlock = "店铺售价待确认，不能下单。";
  } else if (match?.availability === "out_of_stock") {
    purchaseBlock = "暂时没有可售库存。";
  } else if (match?.availability !== "in_stock") {
    purchaseBlock = "可售库存待确认。";
  }
  const showMenuPrice = brand.source === "official-menu" && !isB2BViewer(viewer) && !sellable;
  return {
    id: brand.id,
    name: brand.name,
    nameEn: brand.nameEn,
    kind: brand.kind,
    source: brand.source,
    roastLabel: brand.roastLabel ?? match?.bakeLevel,
    origin: brand.origin,
    process: brand.process,
    flavors: brand.flavors,
    publishedIntro: brand.publishedIntro,
    publishedSpec: brand.source === "brand-site" ? brand.publishedSpec : undefined,
    officialPrices: showMenuPrice ? brand.officialPrices ?? [] : [],
    offer,
    serverProductId: match?.productId,
    serverPriceText: sellable ? match?.priceFromText : undefined,
    serverBakeLevel: match?.bakeLevel,
    availability: match?.availability,
    priceKind: match?.priceKind,
    hidePrice,
    purchaseBlock,
  };
}

let activeCatalog: readonly BrandEntry[] = BRAND_ENTRIES;

/** 豆单数据源可替换。缺省是当前已核实清单；Codex 给出新清单前不要另造名称。 */
export function configureBrandCatalog(entries: readonly BrandEntry[]): void {
  activeCatalog = entries;
}

export function resetBrandCatalog(): void {
  activeCatalog = BRAND_ENTRIES;
}

export function presentShelf(items: readonly ServerCatalogItem[], viewer: PriceViewer | null = null): ShelfRow[] {
  const itemsById = new Map(items.map((item) => [item.productId, item]));
  const rows = activeCatalog.map((brand) => {
    const match = itemsById.get(brand.id);
    itemsById.delete(brand.id);
    return toRow(brand, brand.source === "official-menu" ? match : undefined, viewer);
  });
  for (const item of itemsById.values()) {
    const hidePrice = priceHidden(item, viewer);
    const confirmedPrice = hasConfirmedPrice(item.priceFromText);
    rows.push({
      id: `server:${item.productId}`,
      name: item.name,
      nameEn: item.nameEn,
      kind: "server",
      source: "server",
      roastLabel: item.bakeLevel,
      flavors: [],
      officialPrices: [],
      offer: confirmedPrice ? "server_extra" : "candidate",
      serverProductId: item.productId,
      serverPriceText: !hidePrice && confirmedPrice ? item.priceFromText : undefined,
      availability: item.availability,
      priceKind: item.priceKind,
      hidePrice,
      purchaseBlock: hidePrice
        ? "这是专属价格，当前账号不能查看或购买。"
        : !confirmedPrice
          ? "店铺售价待确认，不能下单。"
          : item.availability === "out_of_stock"
          ? "暂时没有可售库存。"
          : item.availability !== "in_stock"
            ? "可售库存待确认。"
            : undefined,
    });
  }
  return rows;
}

export function officialPriceText(price: OfficialPrice): string {
  return formatCnyMinor(price.priceMinor);
}

export type ShelfQuery = {
  kind: "all" | BeanKind;
  offer: "all" | "sellable" | "candidate" | "menu_unmapped";
  flavor: string;
  group: string;
  q: string;
};

/** 只给已经写在豆单上的风味归组，不新增风味词。 */
export const FLAVOR_GROUPS: readonly { id: string; label: string; flavors: readonly string[] }[] = [
  { id: "floral", label: "花香", flavors: ["茉莉花", "伯爵红茶"] },
  { id: "fruit", label: "果香", flavors: ["柠檬柑橘", "乌梅", "黑布林", "圣女果", "百香果", "菠萝蜜", "红色浆果"] },
  { id: "sweet", label: "甜感", flavors: ["黄糖", "蜂蜜甜", "焦糖", "黑糖"] },
  { id: "cocoa", label: "坚果可可", flavors: ["榛果", "烤杏仁", "花生酱", "黑巧克力", "牛奶巧克力", "烤核桃", "黑可可", "焦糖布丁"] },
  { id: "wood", label: "木香", flavors: ["奶油木香", "草本香料", "轻微烟熏"] },
];

export function availableFlavorGroups(rows: readonly ShelfRow[]): Array<{ id: string; label: string; flavors: string[] }> {
  return FLAVOR_GROUPS.flatMap((group) => {
    const flavors = group.flavors.filter((flavor) => rows.some((row) => row.flavors.includes(flavor)));
    return flavors.length > 0 ? [{ id: group.id, label: group.label, flavors: [...flavors] }] : [];
  });
}

export function flavorOptions(rows: readonly ShelfRow[]): string[] {
  const found = new Set<string>();
  for (const row of rows) {
    for (const flavor of row.flavors) found.add(flavor);
  }
  return [...found];
}

export function filterShelf(rows: readonly ShelfRow[], query: ShelfQuery): ShelfRow[] {
  const q = query.q.trim().toLowerCase();
  return rows.filter((row) => {
    if (query.kind !== "all" && row.kind !== query.kind) return false;
    if (query.offer === "sellable") {
      if (!["sellable", "server_extra"].includes(row.offer) || row.purchaseBlock || row.availability !== "in_stock") return false;
    } else if (query.offer !== "all" && row.offer !== query.offer) return false;
    if (query.group) {
      const group = FLAVOR_GROUPS.find((item) => item.id === query.group);
      if (!group || !row.flavors.some((flavor) => group.flavors.includes(flavor))) return false;
    }
    if (query.flavor && !row.flavors.includes(query.flavor)) return false;
    if (!q) return true;
    const haystack = [row.name, row.nameEn, row.origin, row.process, row.roastLabel, ...row.flavors]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function offerLabel(offer: Offer): string {
  switch (offer) {
    case "sellable":
      return "在售";
    case "menu_unmapped":
      return "菜单已确认 · 未开售";
    case "candidate":
      return "选品中";
    case "server_extra":
      return "店铺在售";
    default:
      return "待确认";
  }
}

export function confirmedCatalogGap(): { blends: number; singles: number; blindBoxes: number } {
  return {
    blends: BRAND_ENTRIES.filter((item) => item.kind === "blend").length,
    singles: BRAND_ENTRIES.filter((item) => item.kind === "single").length,
    blindBoxes: BRAND_ENTRIES.filter((item) => item.kind === "blind_box").length,
  };
}

/** Consumer menu is intentionally smaller than the brand archive. */
export function retailShelf(items: readonly ServerCatalogItem[], viewer: PriceViewer | null = null) {
  return presentShelf([...items], viewer).filter(row => row.source === "official-menu")
    .map(row => ({ ...row, officialPrices: [] as OfficialPrice[] }));
}

export function productScene(raw: string | undefined) {
  if (!raw || raw.length > 96) return "";
  try {
    const id = decodeURIComponent(raw).replace(/^id=/, "");
    return findBrandEntry(id)?.source === "official-menu" ? id : "";
  } catch { return ""; }
}

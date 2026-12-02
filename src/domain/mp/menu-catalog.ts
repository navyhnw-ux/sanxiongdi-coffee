import { formatCnyMinor } from "./money";

/**
 * 官方《产品售价清单》。价格与品种不得增删。
 * 北野的「黄金中烘」只是菜单上的烘焙度名称，不展开配方、组成或比例。
 */
export type MenuUnit = "袋" | "盒";

export type MenuSku = {
  skuId: string;
  name: string;
  netWeightGrams: number;
  unitLabel: MenuUnit;
  priceMinor: number;
  minOrderQty: 1;
};

export type MenuProduct = {
  productId: string;
  name: string;
  nameEn: string;
  /** 菜单上的烘焙度。盲盒没有单一烘焙度。 */
  bakeLevel?: string;
  description?: string;
  skus: MenuSku[];
};

export const MENU_LABEL = "售价清单" as const;

export const REST_GUIDANCE = "建议养豆 7-14 天以达最佳风味。这是饮用建议，不是承诺的可饮日期。";

export const PREBAKE_NOTE = "预烘焙订单。下单后排单新鲜制作。";

const bag = (
  productId: string,
  grams: 227 | 454 | 908,
  priceMinor: number,
): MenuSku => ({
  skuId: `${productId}_${grams}`,
  name: `${grams}g`,
  netWeightGrams: grams,
  unitLabel: "袋",
  priceMinor,
  minOrderQty: 1,
});

export const MENU_PRODUCTS: readonly MenuProduct[] = [
  {
    productId: "rock_blend_1",
    name: "经济 · 岩石拼配 1",
    nameEn: "Rock Blend 1",
    bakeLevel: "中深烘",
    skus: [bag("rock_blend_1", 227, 4580), bag("rock_blend_1", 454, 6600), bag("rock_blend_1", 908, 10800)],
  },
  {
    productId: "rock_blend_2",
    name: "经济 · 岩石拼配 2",
    nameEn: "Rock Blend 2",
    bakeLevel: "中深烘",
    skus: [bag("rock_blend_2", 227, 4580), bag("rock_blend_2", 454, 6600), bag("rock_blend_2", 908, 10800)],
  },
  {
    productId: "spark_blend",
    name: "经典 · 星火拼配",
    nameEn: "Spark Blend",
    bakeLevel: "标准深烘",
    skus: [bag("spark_blend", 227, 5280), bag("spark_blend", 454, 7650), bag("spark_blend", 908, 12500)],
  },
  {
    productId: "kitano_blend",
    name: "精品 · 北野拼配",
    nameEn: "Kitano Blend",
    bakeLevel: "黄金中烘",
    skus: [bag("kitano_blend", 227, 5280), bag("kitano_blend", 454, 7650), bag("kitano_blend", 908, 12500)],
  },
  {
    productId: "ethiopia_sidama",
    name: "应季 · 埃塞西达摩",
    nameEn: "Ethiopia Sidama",
    bakeLevel: "中浅烘",
    skus: [bag("ethiopia_sidama", 227, 5880), bag("ethiopia_sidama", 454, 8400), bag("ethiopia_sidama", 908, 13800)],
  },
  {
    productId: "ethiopia_yirgacheffe",
    name: "应季 · 埃塞耶加雪菲",
    nameEn: "Ethiopia Yirgacheffe",
    bakeLevel: "浅烘焙",
    skus: [
      bag("ethiopia_yirgacheffe", 227, 5880),
      bag("ethiopia_yirgacheffe", 454, 8400),
      bag("ethiopia_yirgacheffe", 908, 13500),
    ],
  },
  {
    productId: "blind_box",
    name: "18g×4 随机风味盲盒",
    nameEn: "Random flavor box",
    description: "由烘焙师于当日现烘豆中随机抽取 4 款不同风味，不是自选组合，也不是四选一。",
    skus: [
      {
        skuId: "blind_box_18x4",
        name: "18g×4",
        netWeightGrams: 72,
        unitLabel: "盒",
        priceMinor: 1990,
        minOrderQty: 1,
      },
    ],
  },
];

export type PublicSku = {
  skuId: string;
  name: string;
  netWeightGrams: number;
  unitLabel: MenuUnit;
  priceMinor: number;
  priceText: string;
  priceKind: "retail";
  minOrderQty: 1;
};

export type PublicCatalogItem = {
  productId: string;
  name: string;
  nameEn: string;
  menuLabel: typeof MENU_LABEL;
  bakeLevel?: string;
  priceFromMinor: number;
  priceFromText: string;
  priceLabel: "零售价";
};

export type PublicProductDetail = PublicCatalogItem & {
  description?: string;
  skus: PublicSku[];
};

export function priceFrom(product: MenuProduct): number {
  return Math.min(...product.skus.map((sku) => sku.priceMinor));
}

export function toPublicCatalogItem(product: MenuProduct): PublicCatalogItem {
  const item: PublicCatalogItem = {
    productId: product.productId,
    name: product.name,
    nameEn: product.nameEn,
    menuLabel: MENU_LABEL,
    priceFromMinor: priceFrom(product),
    priceFromText: formatCnyMinor(priceFrom(product)),
    priceLabel: "零售价",
  };
  if (product.bakeLevel) item.bakeLevel = product.bakeLevel;
  return item;
}

export function toPublicProductDetail(product: MenuProduct): PublicProductDetail {
  const detail: PublicProductDetail = {
    ...toPublicCatalogItem(product),
    skus: product.skus.map((sku) => ({
      skuId: sku.skuId,
      name: sku.name,
      netWeightGrams: sku.netWeightGrams,
      unitLabel: sku.unitLabel,
      priceMinor: sku.priceMinor,
      priceText: formatCnyMinor(sku.priceMinor),
      priceKind: "retail",
      minOrderQty: 1,
    })),
  };
  if (product.description) detail.description = product.description;
  return detail;
}

export function findMenuProduct(productId: string): MenuProduct | undefined {
  return MENU_PRODUCTS.find((product) => product.productId === productId);
}

export function findMenuSku(skuId: string): (MenuSku & { product: MenuProduct }) | undefined {
  for (const product of MENU_PRODUCTS) {
    const sku = product.skus.find((item) => item.skuId === skuId);
    if (sku) return { ...sku, product };
  }
  return undefined;
}

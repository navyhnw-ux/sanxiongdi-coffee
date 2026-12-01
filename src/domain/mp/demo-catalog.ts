import { formatCnyMinor } from "./money";
import type { Availability } from "./types";

/**
 * 预览目录。线上 products/skus 没有售价、图片、上下架字段，且本预览不写托管库。
 * 这些条目都标明演示数据，不是在售库存，也不是真实产地资料。
 */
export type DemoSku = {
  skuId: string;
  name: string;
  netWeightGrams: number;
  unitLabel: "袋";
  priceMinor: number;
  availability: Availability;
  minOrderQty: 1;
};

export type DemoProduct = {
  productId: string;
  name: string;
  category: "咖啡豆";
  origin?: { country: string; region?: string };
  process?: string;
  flavorTags?: string[];
  description?: string;
  skus: DemoSku[];
};

export const DEMO_LABEL = "演示数据" as const;

export const DEMO_PRODUCTS: readonly DemoProduct[] = [
  {
    productId: "demo_bean_a",
    name: "演示豆 A",
    category: "咖啡豆",
    origin: { country: "演示产区", region: "演示产区" },
    process: "演示处理法",
    flavorTags: ["演示风味"],
    description: "这是预览用占位商品，不是在售咖啡，也不是真实批次。",
    skus: [
      {
        skuId: "demo_bean_a_250",
        name: "250g 袋装",
        netWeightGrams: 250,
        unitLabel: "袋",
        priceMinor: 6800,
        availability: "in_stock",
        minOrderQty: 1,
      },
      {
        skuId: "demo_bean_a_500",
        name: "500g 袋装",
        netWeightGrams: 500,
        unitLabel: "袋",
        priceMinor: 12800,
        availability: "in_stock",
        minOrderQty: 1,
      },
    ],
  },
  {
    productId: "demo_bean_b",
    name: "演示豆 B",
    category: "咖啡豆",
    description: "缺货占位。没有产地、庄园、海拔和风味文案，页面应隐藏这些行。",
    skus: [
      {
        skuId: "demo_bean_b_250",
        name: "250g 袋装",
        netWeightGrams: 250,
        unitLabel: "袋",
        priceMinor: 7200,
        availability: "out_of_stock",
        minOrderQty: 1,
      },
    ],
  },
  {
    productId: "demo_bean_c",
    name: "演示豆 C",
    category: "咖啡豆",
    process: "演示处理法",
    description: "只有整袋规格。预览不提供挂耳、粉或杯装。",
    skus: [
      {
        skuId: "demo_bean_c_1000",
        name: "1kg 袋装",
        netWeightGrams: 1000,
        unitLabel: "袋",
        priceMinor: 24800,
        availability: "in_stock",
        minOrderQty: 1,
      },
    ],
  },
];

export type PublicCatalogItem = {
  productId: string;
  name: string;
  demo: true;
  demoLabel: typeof DEMO_LABEL;
  category: "咖啡豆";
  flavorTags?: string[];
  origin?: { country: string; region?: string };
  process?: string;
  priceFromMinor: number;
  priceFromText: string;
  priceLabel: "零售价";
  availability: Availability;
};

export type PublicSku = {
  skuId: string;
  name: string;
  netWeightGrams: number;
  unitLabel: "袋";
  priceMinor: number;
  priceText: string;
  priceKind: "retail";
  availability: Availability;
  minOrderQty: 1;
};

export type PublicProductDetail = PublicCatalogItem & {
  description?: string;
  skus: PublicSku[];
};

function productAvailability(product: DemoProduct): Availability {
  return product.skus.some((sku) => sku.availability === "in_stock")
    ? "in_stock"
    : "out_of_stock";
}

function priceFrom(product: DemoProduct): number {
  const inStock = product.skus.filter((sku) => sku.availability === "in_stock");
  const pool = inStock.length > 0 ? inStock : product.skus;
  return Math.min(...pool.map((sku) => sku.priceMinor));
}

export function toPublicCatalogItem(product: DemoProduct): PublicCatalogItem {
  const item: PublicCatalogItem = {
    productId: product.productId,
    name: product.name,
    demo: true,
    demoLabel: DEMO_LABEL,
    category: product.category,
    priceFromMinor: priceFrom(product),
    priceFromText: formatCnyMinor(priceFrom(product)),
    priceLabel: "零售价",
    availability: productAvailability(product),
  };
  if (product.flavorTags && product.flavorTags.length > 0) {
    item.flavorTags = [...product.flavorTags];
  }
  if (product.origin) item.origin = { ...product.origin };
  if (product.process) item.process = product.process;
  return item;
}

export function toPublicProductDetail(product: DemoProduct): PublicProductDetail {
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
      availability: sku.availability,
      minOrderQty: 1,
    })),
  };
  if (product.description) detail.description = product.description;
  return detail;
}

export function findDemoProduct(productId: string): DemoProduct | undefined {
  return DEMO_PRODUCTS.find((product) => product.productId === productId);
}

export function findDemoSku(skuId: string): (DemoSku & { product: DemoProduct }) | undefined {
  for (const product of DEMO_PRODUCTS) {
    const sku = product.skus.find((item) => item.skuId === skuId);
    if (sku) return { ...sku, product };
  }
  return undefined;
}

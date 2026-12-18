import { formatCnyMinor } from "./money";
import { mpErr, mpOk, type Availability, type MpResult } from "./types";

export type CatalogSku = {
  skuId: string;
  productId: string;
  productName: string;
  name: string;
  netWeightGrams: number;
  unitLabel: "袋" | "盒";
  priceMinor: number;
  availability: Availability;
  minOrderQty: number;
};

export type OrderItemInput = {
  skuId?: unknown;
  quantity?: unknown;
  /** 客户端传来的价格一律忽略。 */
  unitPriceMinor?: unknown;
  priceMinor?: unknown;
  expectedPriceMinor?: unknown;
};

export type PricedLine = {
  skuId: string;
  productId: string;
  name: string;
  productName: string;
  quantity: number;
  unitPriceMinor: number;
  unitPriceText: string;
  lineTotalMinor: number;
  lineTotalText: string;
  availability: Availability;
};

export type PriceQuote = {
  lines: PricedLine[];
  subtotalMinor: number;
  subtotalText: string;
  shippingFeeMinor: number;
  shippingFeeText: string;
  shippingNote: string;
  totalMinor: number;
  totalText: string;
  sellable: boolean;
  issues: Array<{ skuId: string; message: string }>;
};

const SHIPPING_NOTE = "V1 暂不计运费，待产品确认";

export function parseOrderItems(
  items: unknown,
): MpResult<Array<{ skuId: string; quantity: number }>> {
  if (!Array.isArray(items) || items.length === 0) {
    return mpErr("INVALID_INPUT", "请选择至少一件商品");
  }
  if (items.length > 20) {
    return mpErr("INVALID_INPUT", "单次最多 20 行");
  }
  const parsed: Array<{ skuId: string; quantity: number }> = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") {
      return mpErr("INVALID_INPUT", "商品行格式不正确");
    }
    const row = raw as OrderItemInput;
    if (typeof row.skuId !== "string" || !row.skuId.trim()) {
      return mpErr("INVALID_INPUT", "缺少规格");
    }
    const quantity = row.quantity;
    if (typeof quantity !== "number" || !Number.isInteger(quantity)) {
      return mpErr("INVALID_INPUT", "数量必须是整数");
    }
    if (quantity < 1 || quantity > 99) {
      return mpErr("INVALID_INPUT", "数量须为 1 到 99");
    }
    parsed.push({ skuId: row.skuId.trim(), quantity });
  }
  return mpOk(parsed);
}

/**
 * 用目录价重算。入参里的任何价格字段都不读取。
 * V1 运费固定为 0（待产品确认运费规则）。
 */
export function quoteFromCatalog(
  findSku: (skuId: string) => CatalogSku | undefined,
  items: Array<{ skuId: string; quantity: number }>,
): MpResult<PriceQuote> {
  const lines: PricedLine[] = [];
  const issues: Array<{ skuId: string; message: string }> = [];
  for (const item of items) {
    const sku = findSku(item.skuId);
    if (!sku || !Number.isSafeInteger(sku.priceMinor) || sku.priceMinor <= 0 || (sku.unitLabel !== "袋" && sku.unitLabel !== "盒")) {
      return mpErr("PRODUCT_UNAVAILABLE", "商品未上架", {
        skuId: item.skuId,
      });
    }
    if (item.quantity < sku.minOrderQty) {
      return mpErr("INVALID_INPUT", "未达到起订量");
    }
    const lineTotalMinor = sku.priceMinor * item.quantity;
    if (sku.availability !== "in_stock") {
      issues.push({ skuId: sku.skuId, message: "缺货" });
    }
    lines.push({
      skuId: sku.skuId,
      productId: sku.productId,
      name: sku.name,
      productName: sku.productName,
      quantity: item.quantity,
      unitPriceMinor: sku.priceMinor,
      unitPriceText: formatCnyMinor(sku.priceMinor),
      lineTotalMinor,
      lineTotalText: formatCnyMinor(lineTotalMinor),
      availability: sku.availability,
    });
  }
  const subtotalMinor = lines.reduce((sum, line) => sum + line.lineTotalMinor, 0);
  const shippingFeeMinor = 0;
  const totalMinor = subtotalMinor + shippingFeeMinor;
  return mpOk({
    lines,
    subtotalMinor,
    subtotalText: formatCnyMinor(subtotalMinor),
    shippingFeeMinor,
    shippingFeeText: formatCnyMinor(shippingFeeMinor),
    shippingNote: SHIPPING_NOTE,
    totalMinor,
    totalText: formatCnyMinor(totalMinor),
    sellable: issues.length === 0,
    issues,
  });
}

export function assertExpectedTotal(
  quote: PriceQuote,
  expectedTotalMinor: unknown,
): MpResult<true> {
  if (typeof expectedTotalMinor !== "number" || !Number.isInteger(expectedTotalMinor)) {
    return mpErr("INVALID_INPUT", "请携带服务端试算的 expectedTotalMinor");
  }
  if (expectedTotalMinor !== quote.totalMinor) {
    return mpErr("PRICE_CHANGED", "价格已变化，请按最新金额重新确认", {
      totalMinor: quote.totalMinor,
      totalText: quote.totalText,
    });
  }
  return mpOk(true);
}

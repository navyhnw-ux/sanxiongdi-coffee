import { findMenuSku, MENU_PRODUCTS, type MenuUnit } from "./menu-catalog";
import { mpErr, mpOk, type MpResult } from "./types";

/**
 * 官方价目上的稳定规格。这是售价来源。
 * 这里没有内部 products.id / skus.id，不能用来猜测库存规格。
 */
export type OfficialMenuSku = {
  mpSkuId: string;
  mpProductId: string;
  productName: string;
  skuName: string;
  netWeightGrams: number;
  unitLabel: MenuUnit;
  priceMinor: number;
  bakeLevel?: string;
};

export type InternalSkuFacts = {
  skuId: string;
  productId: string;
  netWeightGrams: number;
  unitLabel: string;
};

export type ProvenCatalogBinding = {
  mpSkuId: string;
  mpProductId: string;
  productName: string;
  skuName: string;
  netWeightGrams: number;
  unitLabel: MenuUnit;
  priceMinor: number;
  internalProductId: string;
  internalSkuId: string;
};

export function listOfficialMenuSkus(): OfficialMenuSku[] {
  return MENU_PRODUCTS.flatMap((product) =>
    product.skus.map((sku) => {
      const row: OfficialMenuSku = {
        mpSkuId: sku.skuId,
        mpProductId: product.productId,
        productName: product.name,
        skuName: sku.name,
        netWeightGrams: sku.netWeightGrams,
        unitLabel: sku.unitLabel,
        priceMinor: sku.priceMinor,
      };
      if (product.bakeLevel) row.bakeLevel = product.bakeLevel;
      return row;
    }),
  );
}

/**
 * 只接受调用方已经指明的内部商品和规格。
 * 净含量和单位只用来拒绝不一致的配对，不会据此去搜索另一个规格。
 * 售价只取官方价目，忽略任何传入价格。
 */
export function proveCatalogBinding(
  mpSkuId: string,
  requestedProductId: string,
  internal: InternalSkuFacts,
): MpResult<ProvenCatalogBinding> {
  const menu = findMenuSku(mpSkuId.trim());
  if (!menu) {
    return mpErr("PRODUCT_UNAVAILABLE", "价目上没有这个规格，不能映射，也不会按名称另找");
  }
  const productId = requestedProductId.trim();
  const skuId = internal.skuId.trim();
  if (!productId || !skuId) {
    return mpErr("INVALID_INPUT", "请显式填写内部商品编号和规格编号");
  }
  if (internal.productId !== productId || internal.skuId !== skuId) {
    return mpErr("INVALID_INPUT", "规格不属于所填商品");
  }
  if (internal.netWeightGrams !== menu.netWeightGrams || internal.unitLabel !== menu.unitLabel) {
    return mpErr(
      "PRODUCT_UNAVAILABLE",
      "这个规格和官方价目的净含量或单位不一致，已拒绝。不会改用同名或同克重的其他规格",
    );
  }
  return mpOk({
    mpSkuId: menu.skuId,
    mpProductId: menu.product.productId,
    productName: menu.product.name,
    skuName: menu.name,
    netWeightGrams: menu.netWeightGrams,
    unitLabel: menu.unitLabel,
    priceMinor: menu.priceMinor,
    internalProductId: productId,
    internalSkuId: skuId,
  });
}

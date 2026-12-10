import type { GatewayData } from "./commerce.ts";

type CatalogRow = {
  product_id: string; product_name: string; sku_id: string; sku_name: string; net_weight_grams: number;
  unit_label: string; price_minor: number; bake_level: string | null; in_stock: boolean;
};

const menuLabel = "售价清单";
const money = (minor: number) => `¥${(minor / 100).toFixed(2)}`;
const headers = { "Cache-Control": "no-store" };

export async function readPublicCatalog(url: URL, productId: string | undefined, api: GatewayData, storeId: string) {
  const rows = await api.rpc<CatalogRow[]>("mp_read_public_catalog", { p_storefront_id: storeId });
  const products = new Map<string, CatalogRow[]>();
  for (const row of rows) {
    const product = products.get(row.product_id) ?? [];
    product.push(row);
    products.set(row.product_id, product);
  }

  function summary(rows: CatalogRow[]) {
    const [first] = rows;
    return {
      productId: first.product_id, name: first.product_name, menuLabel, bakeLevel: first.bake_level ?? undefined,
      priceFromText: money(Math.min(...rows.map((row) => row.price_minor))), priceLabel: "起", priceKind: "official",
      availability: rows.some((row) => row.in_stock) ? "in_stock" : "out_of_stock",
    };
  }

  if (productId) {
    const product = products.get(productId);
    if (!product) {
      return Response.json({ ok: false, error: { code: "NOT_FOUND", message: "商品未上架" } }, { status: 404, headers });
    }
    return Response.json({ ok: true, value: {
      menuLabel, product: {
        ...summary(product),
        skus: product.map((row) => ({
          skuId: row.sku_id, name: row.sku_name, netWeightGrams: row.net_weight_grams,
          unitLabel: row.unit_label, priceText: money(row.price_minor), priceKind: "official", minOrderQty: 1,
          availability: row.in_stock ? "in_stock" : "out_of_stock",
        })),
      },
    } }, { headers });
  }

  const search = (url.searchParams.get("q") ?? "").trim().slice(0, 80).toLowerCase();
  const cursor = url.searchParams.get("cursor");
  const requested = Number(url.searchParams.get("limit") ?? 20);
  const limit = Number.isInteger(requested) ? Math.min(50, Math.max(1, requested)) : 20;
  const matching = [...products.values()]
    .map(summary)
    .filter((item) => !search || `${item.name} ${item.productId} ${item.bakeLevel ?? ""}`.toLowerCase().includes(search));
  const start = cursor ? matching.findIndex((item) => item.productId === cursor) + 1 : 0;
  const items = matching.slice(start, start + limit);
  return Response.json({ ok: true, value: {
    menuLabel, items, nextCursor: start + items.length < matching.length ? items.at(-1)?.productId : null,
  } }, { headers });
}

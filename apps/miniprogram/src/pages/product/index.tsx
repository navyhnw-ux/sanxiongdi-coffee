import { Button, Text, View } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";
import { useEffect, useState } from "react";
import { Field, ServerPrice, Stock, VisualSet } from "../../components/ui";
import {
  DRINK_GUIDANCE,
  findBrandEntry,
  officialPriceText,
  presentShelf,
  type ServerCatalogItem,
  type ShelfRow,
} from "../../domain/brand-shelf";
import { b2bNotice, decidePurchase } from "../../domain/commerce-guards";
import { api, type CatalogItem, type ProductDetail } from "../../services/api";
import { addToCart } from "../../services/cart";
import { loadSession } from "../../services/session";

export default function ProductPage() {
  const router = useRouter();
  const productId = router.params.id ?? "";
  const shelfId = router.params.shelf ?? "";
  const [row, setRow] = useState<ShelfRow | null>(shelfId ? presentShelf([]).find((item) => item.id === shelfId) ?? null : null);
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [skuId, setSkuId] = useState("");
  const [qty, setQty] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  function load() {
    setLoading(true);
    setError("");
    const viewer = { b2bStatus: loadSession()?.account.b2bStatus };
    void api<{ items: CatalogItem[] }>("/api/mp/v1/catalog/products?limit=50", { auth: false })
      .then(async (catalog) => {
        const items: ServerCatalogItem[] = catalog.items.map((item) => ({
          productId: item.productId,
          name: item.name,
          nameEn: item.nameEn,
          bakeLevel: item.bakeLevel,
          priceFromText: item.priceFromText,
          priceKind: item.priceKind,
        }));
        const shelf = presentShelf(items, viewer);
        const matched = shelf.find((item) => item.id === shelfId)
          ?? shelf.find((item) => item.serverProductId === productId);
        setRow(matched ?? (shelfId ? presentShelf([], viewer).find((item) => item.id === shelfId) ?? null : null));
        const serverId = productId || matched?.serverProductId || "";
        if (!serverId || matched?.hidePrice) {
          setProduct(null);
          return;
        }
        const detail = await api<{ product: ProductDetail }>(
          `/api/mp/v1/catalog/products/${encodeURIComponent(serverId)}`,
          { auth: false },
        );
        setProduct(detail.product);
        setSkuId(detail.product.skus[0]?.skuId ?? "");
      })
      .catch((cause: unknown) => {
        const fallback = shelfId ? presentShelf([], viewer).find((item) => item.id === shelfId) ?? null : null;
        setRow(fallback);
        setProduct(null);
        setError(cause instanceof Error ? cause.message : "商品暂时无法读取");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    // shelf and server id define this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId, shelfId]);

  const brand = row ? findBrandEntry(row.id) : undefined;
  const sku = product?.skus.find((item) => item.skuId === skuId) ?? product?.skus[0];
  const availability = sku?.availability ?? row?.availability;
  const offer = row?.offer ?? (product ? "server_extra" : "none");
  const decision = decidePurchase({
    offer,
    availability,
    hidePrice: row?.hidePrice,
    loggedIn: Boolean(loadSession()),
    intent: "checkout",
    quantity: qty,
  });
  const addDecision = decidePurchase({
    offer,
    availability,
    hidePrice: row?.hidePrice,
    loggedIn: true,
    intent: "add",
    quantity: qty,
  });
  const notice = b2bNotice(loadSession()?.account.b2bStatus);
  const title = product?.name || row?.name || "这支咖啡";

  function remember(): boolean {
    if (!product || !sku || !addDecision.ok) return false;
    addToCart({
      skuId: sku.skuId,
      productId: product.productId,
      productName: product.name,
      skuName: sku.name,
      unitPriceText: sku.priceText,
      quantity: qty,
      availability: sku.availability,
    });
    return true;
  }

  return (
    <View className="page product-page">
      <Text className="eyebrow">{row ? (brand?.kind === "blend" ? "拼配" : brand?.kind === "single" ? "单品" : "咖啡") : "商品"}</Text>
      <VisualSet productKey={row?.id || productId} />
      {loading ? <Text className="muted">正在核对店铺里的规格和库存…</Text> : null}
      {error ? <Text className="error" onClick={load}>{error}。点击重试。</Text> : null}
      <Text className="product-detail-title">{title}</Text>
      {row?.nameEn || product?.nameEn ? <Text className="product-detail-en">{row?.nameEn || product?.nameEn}</Text> : null}
      {notice ? <Text className="warning">{notice}</Text> : null}
      <View className="product-detail-price">
        <ServerPrice large text={sku?.priceText || row?.serverPriceText} />
        {!sku && !row?.serverPriceText ? <Text className="muted">{row?.officialPrices.length ? "官方菜单价，当前不能下单" : "未定价"}</Text> : <Text className="muted">结算金额以服务端报价为准</Text>}
      </View>
      {row?.officialPrices.map((price) => (
        <View className="receipt-row" key={price.label}>
          <Text className="muted">{price.label} · 官方菜单 · 未开售</Text>
          <Text className="price">{officialPriceText(price)}</Text>
        </View>
      ))}
      <Field label="烘焙度" value={row?.roastLabel || product?.bakeLevel} />
      <Field label="产地" value={row?.origin} />
      <Field label="处理法" value={row?.process} />
      <Field label="风味" value={row && row.flavors.length > 0 ? row.flavors.join("、") : undefined} />
      {row?.publishedSpec ? <Text className="muted">品牌站规格 {row.publishedSpec}。这不是当前店铺的在售规格。</Text> : null}
      {row?.publishedIntro ? <Text className="prose">{row.publishedIntro}</Text> : null}
      {row?.source === "brand-site" && row.publishedIntro ? <Text className="detail-disclaimer">这段是品牌站已发布文案，不是本批次杯测。</Text> : null}
      {brand?.source === "official-menu" && brand.kind !== "blind_box" ? <Text className="detail-note">{DRINK_GUIDANCE}</Text> : null}
      {product ? (
        <>
          <Text className="section-title">规格</Text>
          <View className="sku-list">
            {product.skus.map((item) => (
              <Button key={item.skuId} className={item.skuId === sku?.skuId ? "sku on" : "sku"} onClick={() => setSkuId(item.skuId)}>
                {item.name}{item.availability === "out_of_stock" ? " · 缺货" : ""}
              </Button>
            ))}
          </View>
          {sku ? <Stock value={sku.availability} /> : null}
        </>
      ) : null}
      <View className="dock product-dock">
        {addDecision.ok ? (
          <>
            <View className="stepper">
              <Button className="stepper-btn" onClick={() => setQty((value) => Math.max(1, value - 1))}>−</Button>
              <Text className="qty">{qty}</Text>
              <Button className="stepper-btn" onClick={() => setQty((value) => Math.min(99, value + 1))}>+</Button>
            </View>
            <Button className="btn-secondary" onClick={() => {
              if (remember()) void Taro.showToast({ title: "已放入购物袋", icon: "none" });
            }}>加入购物袋</Button>
            <Button className="btn" onClick={() => {
              if (!remember()) return;
              if (!decision.ok && decision.code === "login") {
                void Taro.switchTab({ url: "/pages/mine/index" });
                return;
              }
              void Taro.navigateTo({ url: "/pages/checkout/index" });
            }}>{decision.ok ? "去结算" : "登录后结算"}</Button>
          </>
        ) : (
          <Text className="muted">{addDecision.reason}</Text>
        )}
      </View>
    </View>
  );
}

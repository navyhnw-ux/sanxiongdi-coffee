import { Button, Text, View } from "@tarojs/components";
import Taro, { useDidShow, useRouter } from "@tarojs/taro";
import { useEffect, useRef, useState } from "react";
import { Field, ServerPrice, Stock, VisualSet } from "../../components/ui";
import {
  DRINK_GUIDANCE,
  findBrandEntry,
  officialPriceText,
  presentShelf,
  resolveShelfProductId,
  type ShelfRow,
} from "../../domain/brand-shelf";
import { b2bNotice, decidePurchase } from "../../domain/commerce-guards";
import { api, ApiError, type ProductDetail } from "../../services/api";
import { addToCart, loadCart } from "../../services/cart";
import { loadSession } from "../../services/session";

export default function ProductPage() {
  const router = useRouter();
  const productId = router.params.id ?? "";
  const shelfId = router.params.shelf ?? "";
  const [row, setRow] = useState<ShelfRow | null>(shelfId ? presentShelf([], loadSession()?.account ?? null).find((item) => item.id === shelfId) ?? null : null);
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [skuId, setSkuId] = useState("");
  const [qty, setQty] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const revision = useRef(0);
  const [bagCount, setBagCount] = useState(() => loadCart().reduce((n, line) => n + line.quantity, 0));
  const lastAdd = useRef<{ skuId: string; quantity: number; after: number } | null>(null);
  useDidShow(() => {
    const cart = loadCart();
    setBagCount(cart.reduce((n, line) => n + line.quantity, 0));
    if (!cart.some(line => line.skuId === lastAdd.current?.skuId && line.quantity === lastAdd.current.after)) {
      lastAdd.current = null;
    }
  });
  function load() {
    const request = ++revision.current;
    setLoading(true);
    setError("");
    setProduct(null);
    const viewer = loadSession()?.account ?? null;
    const fallback = presentShelf([], viewer).find((item) => item.id === (shelfId || productId)) ?? null;
    setRow(fallback);

    const serverId = resolveShelfProductId(shelfId, productId);
    if (!serverId) {
      if (!fallback || (productId && productId !== fallback.id)) setError("商品链接无效");
      setLoading(false);
      return;
    }

    void api<{ product: ProductDetail }>(`/api/mp/v1/catalog/products/${encodeURIComponent(serverId)}`, { auth: false })
      .then(({ product: detail }) => {
        if (request !== revision.current) return;
        if (detail.productId !== serverId) throw new Error("商品信息与链接不一致");
        const nextRow = presentShelf([detail], viewer).find((item) => item.serverProductId === serverId);
        if (!nextRow) throw new Error("商品暂未开售");
        setRow(nextRow);
        if (nextRow.hidePrice) return;

        const skus = detail.skus.filter((item) => item.priceKind !== "b2b" || viewer?.b2bStatus === "active");
        setProduct({ ...detail, skus });
        const initial = skus.find(item => item.availability === "in_stock") ?? skus[0];
        setSkuId(initial?.skuId ?? "");
        setQty(Math.max(1, initial?.minOrderQty || 1));
      })
      .catch((cause: unknown) => {
        if (request !== revision.current || (fallback && cause instanceof ApiError && cause.code === "NOT_FOUND")) return;
        setError(cause instanceof Error ? cause.message : "商品暂时无法读取");
      })
      .finally(() => {
        if (request === revision.current) setLoading(false);
      });

  }

  useEffect(() => {
    load();
    return () => { revision.current++; };
    // shelf and server id define this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId, shelfId]);

  const brand = row ? findBrandEntry(row.id) : undefined;
  const sku = product?.skus.find((item) => item.skuId === skuId) ?? product?.skus[0];
  const availability = sku?.availability;
  const offer = row?.offer ?? (product ? "server_extra" : "none");
  const decision = decidePurchase({
    offer,
    availability,
    hidePrice: row?.hidePrice,
    priceText: sku?.priceText,
    loggedIn: Boolean(loadSession()),
    intent: "checkout",
    quantity: qty,
  });
  const addDecision = decidePurchase({
    offer,
    availability,
    hidePrice: row?.hidePrice,
    priceText: sku?.priceText,
    loggedIn: true,
    intent: "add",
    quantity: qty,
  });
  const notice = b2bNotice(loadSession()?.account.b2bStatus);
  const title = product?.name || row?.name || "这支咖啡";

  function remember(): boolean {
    if (!product || !sku || !addDecision.ok) return false;
    const before = loadCart().find(line => line.skuId === sku.skuId)?.quantity ?? 0;
    if (before + qty > 99) {
      void Taro.showToast({title: "同一规格最多 99 件，请先调整购物袋", icon: "none"});
      return false;
    }
    addToCart({
      skuId: sku.skuId,
      productId: product.productId,
      productName: product.name,
      skuName: sku.name,
      unitPriceText: sku.priceText,
      quantity: qty,
      availability: sku.availability,
    });
    lastAdd.current = { skuId: sku.skuId, quantity: qty, after: before + qty };
    setBagCount(loadCart().reduce((n, line) => n + line.quantity, 0));
    return true;
  }

  return (
    <View className="page retail-page product-page">
      <View className="retail-row">
        <Text className="eyebrow">{brand?.kind === "blend" ? "拼配咖啡" : brand?.kind === "single" ? "单品咖啡" : brand?.kind === "blind_box" ? "风味盲盒" : "本季咖啡"}</Text>
        <Button className="plain-action" onClick={() => Taro.navigateTo({url:"/pages/cart/index"})}>购物袋{bagCount ? " (" + bagCount + ")" : ""}　›</Button>
      </View>
      <VisualSet key={row?.id || productId} productKey={row?.id || productId} />
      {loading ? <Text className="muted">正在核对店铺里的规格和库存…</Text> : null}
      {error ? <Text className="error" onClick={load}>{error}。点击重试。</Text> : null}
      <Text className="product-detail-title">{title}</Text>
      {row?.nameEn || product?.nameEn ? <Text className="retail-sub">{row?.nameEn || product?.nameEn}</Text> : null}
      {row?.flavors.length ? <View className="flavor-notes">{row.flavors.map(name => <Text className="flavor-note" key={name}>{name}</Text>)}</View> : null}
      {notice ? <Text className="warning">{notice}</Text> : null}
      <View className="product-detail-price">
        <ServerPrice large text={sku?.priceText || row?.serverPriceText} />
        {!sku && !row?.serverPriceText ? <Text className="muted">{row?.hidePrice ? "当前账号不可查看专属价" : row?.officialPrices.length ? "菜单参考价" : "价格待确认"}</Text> : <Text className="muted">结算金额以服务端报价为准</Text>}
      </View>
      {!row?.hidePrice && row?.officialPrices.map((price) => (
        <View className="receipt-row" key={price.label}>
          <Text className="muted">{price.label}</Text>
          <Text className="price">{officialPriceText(price)}</Text>
        </View>
      ))}
      {product ? (
        <>
          <Text className="section-title">规格</Text>
          <View className="sku-list">
            {product.skus.map((item) => (
              <Button key={item.skuId} className={item.skuId === sku?.skuId ? "sku on" : "sku"} onClick={() => {setSkuId(item.skuId); setQty(Math.max(1, item.minOrderQty || 1));}}>
                {item.name}{item.availability === "out_of_stock" ? "，缺货" : ""}
              </Button>
            ))}
          </View>
          {sku ? <Stock value={sku.availability} /> : null}
        </>
      ) : null}
      {brand?.kind !== "blind_box" ? <View className="retail-block">
        <Text className="retail-title">咖啡档案</Text>
      <Field label="烘焙度" value={row?.roastLabel || product?.bakeLevel} />
      <Field label="产地" value={row?.origin} />
      <Field label="处理法" value={row?.process} />

      {row?.publishedSpec ? <Text className="muted">品牌站规格 {row.publishedSpec}。这不是当前店铺的在售规格。</Text> : null}
      {row?.publishedIntro ? <Text className="prose">{row.publishedIntro}</Text> : null}
      {row?.source === "brand-site" && row.publishedIntro ? <Text className="detail-disclaimer">这段是品牌站已发布文案，不是本批次杯测。</Text> : null}
      {brand?.source === "official-menu" ? <Text className="detail-note">{DRINK_GUIDANCE}</Text> : null}
      </View> : null}
      <View className="dock product-dock">
        {addDecision.ok ? (
          <>
            <View className="stepper">
              <Button className="stepper-btn" disabled={qty <= (sku?.minOrderQty || 1)} onClick={() => setQty(value => Math.max(sku?.minOrderQty || 1, value - 1))}>−</Button>
              <Text className="qty">{qty}</Text>
              <Button className="stepper-btn" disabled={qty >= 99} onClick={() => setQty((value) => Math.min(99, value + 1))}>+</Button>
            </View>
            <Button className="btn-secondary" onClick={() => {
              if (remember()) void Taro.showToast({ title: "已放入购物袋", icon: "none" });
            }}>加入购物袋</Button>
            <Button className="btn" onClick={() => {
              // After an explicit add, checkout should not add the same selection again.
              const added = lastAdd.current;
              const included = added && added.skuId === sku?.skuId && added.quantity === qty &&
                loadCart().some(line => line.skuId === added.skuId && line.quantity === added.after);
              if (!included && !remember()) return;
              if (!decision.ok && decision.code === "login") {
                void Taro.switchTab({ url: "/pages/mine/index" });
                return;
              }
              void Taro.navigateTo({ url: "/pages/checkout/index" });
            }}>{decision.ok ? "去结算" : "登录后结算"}</Button>
          </>
        ) : (
          <View className="retail-row retail-wide"><Text className="retail-sub">{loading ? "正在核对库存…" : error ? "库存暂时无法确认" : addDecision.reason}</Text>
            <Button className="plain-action" onClick={() => Taro.switchTab({url:"/pages/catalog/index"})}>看豆单 ›</Button></View>
        )}
      </View>
    </View>
  );
}


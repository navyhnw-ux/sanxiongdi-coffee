import { Button, Text, View } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";
import { useEffect, useState } from "react";
import { DemoBadge, PhotoFrame, ServerPrice } from "../../components/ui";
import { api, type ProductDetail } from "../../services/api";
import { addToCart } from "../../services/cart";
import { loadSession } from "../../services/session";

export default function ProductPage() {
  const router = useRouter();
  const productId = router.params.id ?? "";
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [skuId, setSkuId] = useState("");
  const [qty, setQty] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!productId) {
        setError("缺少商品");
        setLoading(false);
        return;
      }
      setLoading(true);
      setError("");
      try {
        const value = await api<{ menuLabel: string; product: ProductDetail }>(
          `/api/mp/v1/catalog/products/${encodeURIComponent(productId)}`,
          { auth: false },
        );
        if (cancelled) return;
        setProduct(value.product);
        setSkuId(value.product.skus[0]?.skuId ?? "");
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "商品加载失败");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [productId]);

  const sku = product?.skus.find((item) => item.skuId === skuId);
  const unavailable = sku?.availability === "out_of_stock";
  const canBuy = Boolean(sku) && !unavailable;

  function remember() {
    if (!product || !sku) return false;
    addToCart({
      skuId: sku.skuId,
      productId: product.productId,
      productName: product.name,
      skuName: sku.name,
      unitPriceText: sku.priceText,
      quantity: qty,
    });
    return true;
  }

  return (
    <View className="page product-page">
      <DemoBadge label="THREE BROTHERS · COFFEE" />
      {product ? <PhotoFrame tall tone="roast" title={product.name} subtitle={product.nameEn || "SMALL BATCH ROAST"} /> : null}
      {loading ? <Text className="muted">正在打开这支咖啡…</Text> : null}
      {error ? <Text className="error">{error}</Text> : null}
      {product ? (
        <>
          <Text className="product-detail-kicker">{product.bakeLevel || product.priceLabel || "咖啡豆"}</Text>
          <Text className="product-detail-title">{product.name}</Text>
          {product.nameEn ? <Text className="product-detail-en">{product.nameEn}</Text> : null}
          <View className="product-detail-price">
            <ServerPrice large text={sku?.priceText || product.priceFromText} />
            <Text className="muted">人民币 · 零售价</Text>
          </View>
          {product.description ? <Text className="product-detail-description">{product.description}</Text> : null}
          <View className="detail-divider" />
          <Text className="section-eyebrow">CHOOSE YOUR SIZE</Text>
          <Text className="section-title">选择规格</Text>
          <View className="sku-list">
            {product.skus.map((item) => (
              <Button
                key={item.skuId}
                className={item.skuId === skuId ? "sku on" : "sku"}
                onClick={() => setSkuId(item.skuId)}
              >
                {item.name}
              </Button>
            ))}
          </View>
          {sku ? (
            <View className="selected-sku">
              <Text className="muted">净含量 {sku.netWeightGrams}g · {sku.unitLabel}</Text>
              <ServerPrice text={sku.priceText} />
              {unavailable ? <Text className="muted">这个规格暂时没有可售库存</Text> : null}
            </View>
          ) : null}
          <View className="detail-divider" />
          <Text className="section-eyebrow">A NOTE FROM OUR ROASTERY</Text>
          <Text className="detail-note">我们坚持小批次烘焙。商品的产地、处理法、批次与杯测信息，将以已核实的批次档案为准逐步开放。</Text>
          <Text className="detail-disclaimer">当前页面为消费者端技术预览；产地资料与实物摄影尚待商家补录。</Text>
        </>
      ) : null}
      {product ? (
        <View className="dock product-dock">
          <View className="stepper">
            <Button className="stepper-btn" onClick={() => setQty((value) => Math.max(1, value - 1))}>−</Button>
            <Text className="qty">{qty}</Text>
            <Button className="stepper-btn" onClick={() => setQty((value) => Math.min(99, value + 1))}>+</Button>
          </View>
          <Button className="btn-secondary" {...(canBuy ? {} : { disabled: true })} onClick={() => {
            if (remember()) Taro.showToast({ title: "已放入购物袋", icon: "none" });
          }}>加入购物袋</Button>
          <Button className="btn" {...(canBuy ? {} : { disabled: true })} onClick={() => {
            if (!remember()) return;
            if (!loadSession()) {
              Taro.switchTab({ url: "/pages/mine/index" });
              return;
            }
            Taro.navigateTo({ url: "/pages/checkout/index" });
          }}>立即购买</Button>
        </View>
      ) : null}
    </View>
  );
}

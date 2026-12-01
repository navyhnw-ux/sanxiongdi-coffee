import { Button, Text, View } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";
import { useEffect, useState } from "react";
import { DemoBanner, Field, ServerPrice, Stock, originText } from "../../components/ui";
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
      try {
        const value = await api<{ demoLabel: string; product: ProductDetail }>(
          `/api/mp/v1/catalog/products/${productId}`,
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
    return () => {
      cancelled = true;
    };
  }, [productId]);

  const sku = product?.skus.find((item) => item.skuId === skuId);

  function remember() {
    if (!product || !sku || sku.availability !== "in_stock") return false;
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
    <View className="page">
      <DemoBanner label={product?.demoLabel} />
      <View className="photo-slot">
        <Text>暂无实物图</Text>
      </View>
      {loading ? <Text className="muted">正在加载</Text> : null}
      {error ? <Text className="error">{error}</Text> : null}
      {product ? (
        <>
          <Text className="h1">{product.name}</Text>
          <View className="row">
            <ServerPrice text={sku?.priceText || product.priceFromText} />
            <Stock value={sku?.availability || product.availability} />
          </View>
          {product.priceLabel ? <Text className="muted">{product.priceLabel}</Text> : null}
          {product.description ? <Text>{product.description}</Text> : null}
          <Field label="产区" value={originText(product.origin)} />
          <Field label="处理法" value={product.process} />
          {product.flavorTags && product.flavorTags.length > 0 ? (
            <Field label="风味" value={product.flavorTags.join("、")} />
          ) : null}
          <Text className="h2">规格</Text>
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
            <Text className="muted">
              {sku.netWeightGrams}g / {sku.unitLabel}
            </Text>
          ) : null}
          <View className="stepper">
            <Button className="stepper-btn" onClick={() => setQty((value) => Math.max(1, value - 1))}>
              −
            </Button>
            <Text className="qty">{qty}</Text>
            <Button className="stepper-btn" onClick={() => setQty((value) => Math.min(99, value + 1))}>
              +
            </Button>
          </View>
          <View className="actions">
            <Button
              className="btn-secondary"
              {...(sku && sku.availability === "in_stock" ? {} : { disabled: true })}
              onClick={() => {
                if (remember()) Taro.showToast({ title: "已放入购物车", icon: "none" });
              }}
            >
              加入购物车
            </Button>
            <Button
              className="btn"
              {...(sku && sku.availability === "in_stock" ? {} : { disabled: true })}
              onClick={() => {
                if (!remember()) return;
                if (!loadSession()) {
                  Taro.switchTab({ url: "/pages/mine/index" });
                  return;
                }
                Taro.navigateTo({ url: "/pages/checkout/index" });
              }}
            >
              去结算
            </Button>
          </View>
        </>
      ) : null}
    </View>
  );
}

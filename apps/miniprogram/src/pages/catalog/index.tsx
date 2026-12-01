import { Button, Input, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useState } from "react";
import { DemoBanner, Empty, ServerPrice, Stock, originText } from "../../components/ui";
import { api, type CatalogItem } from "../../services/api";

export default function CatalogPage() {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [label, setLabel] = useState("演示数据");

  async function load(query: string) {
    setLoading(true);
    setError("");
    try {
      const value = await api<{ demoLabel: string; items: CatalogItem[] }>(
        `/api/mp/v1/catalog/products?limit=20${query ? `&q=${encodeURIComponent(query)}` : ""}`,
        { auth: false },
      );
      setLabel(value.demoLabel);
      setItems(value.items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "目录加载失败");
    } finally {
      setLoading(false);
    }
  }

  useDidShow(() => {
    void load(q);
  });

  return (
    <View className="page">
      <DemoBanner label={label} />
      <Text className="h1">商城</Text>
      <Input
        className="input"
        value={draft}
        placeholder="搜索演示商品名称"
        onInput={(event) => setDraft(event.detail.value)}
      />
      <Button
        className="btn-secondary"
        onClick={() => {
          setQ(draft.trim());
          void load(draft.trim());
        }}
      >
        搜索
      </Button>
      <Button className="btn-quiet" onClick={() => Taro.navigateTo({ url: "/pages/cart/index" })}>
        购物车
      </Button>
      {loading ? <Text className="muted">正在加载</Text> : null}
      {error ? <Text className="error">{error}</Text> : null}
      {!loading && items.length === 0 ? <Empty title="没有匹配的商品" /> : null}
      {items.map((product) => (
        <View
          className="card"
          key={product.productId}
          onClick={() => Taro.navigateTo({ url: `/pages/product/index?id=${product.productId}` })}
        >
          <View className="row">
            <Text className="card-title">{product.name}</Text>
            <Stock value={product.availability} />
          </View>
          <ServerPrice text={product.priceFromText} />
          {originText(product.origin) ? <Text className="muted">{originText(product.origin)}</Text> : null}
          {product.process ? <Text className="muted">{product.process}</Text> : null}
          {product.flavorTags && product.flavorTags.length > 0 ? (
            <View className="tags">
              {product.flavorTags.map((tag) => (
                <Text className="tag" key={tag}>
                  {tag}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

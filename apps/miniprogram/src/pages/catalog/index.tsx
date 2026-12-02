import { Button, Input, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useState } from "react";
import { DemoBadge, Empty, PhotoFrame, ServerPrice, Stock, originText } from "../../components/ui";
import { api, type CatalogItem } from "../../services/api";

export default function CatalogPage() {
  const [items, setItems] = useState<CatalogItem[]>([]);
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
    void load(draft.trim());
  });

  return (
    <View className="page">
      <DemoBadge label={label} />
      <View className="mast">
        <Text className="page-title">商城</Text>
        <Text className="text-link" onClick={() => Taro.navigateTo({ url: "/pages/cart/index" })}>
          购物袋
        </Text>
      </View>
      <View className="search-row">
        <Input
          className="search-input"
          value={draft}
          placeholder="搜索名称"
          onInput={(event) => setDraft(event.detail.value)}
          onConfirm={() => void load(draft.trim())}
        />
        <Button className="search-go" onClick={() => void load(draft.trim())}>
          搜索
        </Button>
      </View>
      {loading ? <Text className="muted">正在陈列</Text> : null}
      {error ? <Text className="error">{error}</Text> : null}
      {!loading && items.length === 0 ? <Empty title="没有匹配的豆子" /> : null}
      <View className="grid">
        {items.map((product) => (
          <View
            className="tile"
            key={product.productId}
            onClick={() => Taro.navigateTo({ url: `/pages/product/index?id=${product.productId}` })}
          >
            <PhotoFrame />
            <Text className="tile-name">{product.name}</Text>
            {originText(product.origin) ? <Text className="tile-meta">{originText(product.origin)}</Text> : null}
            {product.process ? <Text className="tile-meta">{product.process}</Text> : null}
            <ServerPrice text={product.priceFromText} />
            <Stock value={product.availability} />
          </View>
        ))}
      </View>
    </View>
  );
}

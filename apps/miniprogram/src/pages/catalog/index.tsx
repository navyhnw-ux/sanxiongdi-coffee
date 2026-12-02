import { Button, Input, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useState } from "react";
import { DemoBadge, Empty, ServerPrice } from "../../components/ui";
import { api, type CatalogItem } from "../../services/api";

export default function CatalogPage() {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [label, setLabel] = useState("售价清单");

  async function load(query: string) {
    setLoading(true);
    setError("");
    try {
      const value = await api<{ menuLabel: string; items: CatalogItem[] }>(
        `/api/mp/v1/catalog/products?limit=20${query ? `&q=${encodeURIComponent(query)}` : ""}`,
        { auth: false },
      );
      setLabel(value.menuLabel);
      setItems(value.items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "目录加载失败");
    } finally {
      setLoading(false);
    }
  }

  useDidShow(() => void load(draft.trim()));

  return (
    <View className="page catalog-page">
      <DemoBadge label="FRESHLY ROASTED · SMALL LOTS" />
      <View className="catalog-heading">
        <Text className="section-eyebrow">SHOP THE COFFEE</Text>
        <Text className="catalog-title">挑一支，喜欢的风味。</Text>
        <Text className="muted">从日常拼配到当季单品，找到适合自己的那一杯。</Text>
      </View>
      <View className="search-row search-card">
        <Input
          className="search-input"
          value={draft}
          placeholder="搜索咖啡名称"
          onInput={(event) => setDraft(event.detail.value)}
          onConfirm={() => void load(draft.trim())}
        />
        <Button className="search-go" onClick={() => void load(draft.trim())}>搜索</Button>
      </View>
      <View className="catalog-meta">
        <Text className="section-eyebrow">{label.toUpperCase()}</Text>
        <Text className="muted">{loading ? "正在更新豆单…" : `${items.length} 款咖啡`}</Text>
      </View>
      {error ? <Text className="error">{error}</Text> : null}
      {!loading && items.length === 0 ? <Empty title="没有找到这支咖啡" body="试试其他名称，或清空搜索条件。" /> : null}
      <View className="catalog-grid">
        {items.map((product, index) => (
          <View
            className="catalog-card"
            key={product.productId}
            onClick={() => Taro.navigateTo({ url: `/pages/product/index?id=${product.productId}` })}
          >
            <View className={`catalog-art catalog-art-${index % 3}`}>
              <Text className="catalog-art-logo">TB</Text>
              <Text className="catalog-art-small">THREE BROTHERS COFFEE</Text>
              <Text className="catalog-art-origin">{product.nameEn || "SMALL BATCH"}</Text>
            </View>
            <View className="catalog-card-copy">
              <Text className="catalog-product-name">{product.name}</Text>
              {product.nameEn ? <Text className="product-en">{product.nameEn}</Text> : null}
              {product.bakeLevel ? <Text className="product-meta">{product.bakeLevel}</Text> : null}
              <View className="catalog-price-row">
                <ServerPrice text={product.priceFromText} />
                <Text className="product-arrow">↗</Text>
              </View>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

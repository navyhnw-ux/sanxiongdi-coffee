import { Button, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useState } from "react";
import { DemoBanner, ServerPrice, Stock, originText } from "../../components/ui";
import { api, type HomeContent } from "../../services/api";

export default function HomePage() {
  const [home, setHome] = useState<HomeContent | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    setError("");
    try {
      setHome(await api<HomeContent>("/api/mp/v1/content/home", { auth: false }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "首页加载失败");
    } finally {
      setLoading(false);
    }
  }

  useDidShow(() => {
    void load();
  });

  return (
    <View className="page">
      <DemoBanner label={home?.demoLabel} />
      <Text className="h1">{home?.title || "三兄弟咖啡"}</Text>
      {home?.story ? <Text className="muted">{home.story}</Text> : null}
      {loading ? <Text className="muted">正在加载</Text> : null}
      {error ? <Text className="error">{error}</Text> : null}
      {error ? (
        <Button className="btn-secondary" onClick={() => void load()}>
          重试
        </Button>
      ) : null}
      {home?.blocks.map((block) => (
        <View className="card" key={block.id}>
          <Text className="card-title">{block.title}</Text>
          <Text className="muted">{block.body}</Text>
        </View>
      ))}
      <Text className="h2">目录</Text>
      <Button className="btn-quiet" onClick={() => Taro.navigateTo({ url: "/pages/cart/index" })}>
        购物车
      </Button>
      {home?.products.map((product) => (
        <View
          className="card"
          key={product.productId}
          onClick={() =>
            Taro.navigateTo({ url: `/pages/product/index?id=${product.productId}` })
          }
        >
          <View className="row">
            <Text className="card-title">{product.name}</Text>
            <Stock value={product.availability} />
          </View>
          <ServerPrice text={product.priceFromText} />
          {product.priceLabel ? <Text className="muted">{product.priceLabel}</Text> : null}
          {originText(product.origin) ? (
            <Text className="muted">{originText(product.origin)}</Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

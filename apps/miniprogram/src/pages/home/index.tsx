import { Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useState } from "react";
import { DemoBadge, PhotoFrame, ServerPrice } from "../../components/ui";
import { api, type HomeContent } from "../../services/api";

export default function HomePage() {
  const [home, setHome] = useState<HomeContent | null>(null);
  const [error, setError] = useState("");

  function load() {
    void api<HomeContent>("/api/mp/v1/content/home", { auth: false })
      .then((value) => {
        setHome(value);
        setError("");
      })
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : "首页加载失败");
      });
  }

  useDidShow(() => {
    load();
  });

  return (
    <View className="page">
      <DemoBadge label={home?.menuLabel} />
      <View className="mast">
        <View>
          <Text className="kicker">三兄弟</Text>
          <Text className="wordmark">{home?.title?.replace("三兄弟", "") || "咖啡"}</Text>
        </View>
        <Text className="text-link" onClick={() => Taro.navigateTo({ url: "/pages/cart/index" })}>
          购物袋
        </Text>
      </View>
      <Text className="lede">{home?.story || "应季鲜豆。自家烘焙。小批次。"}</Text>
      {home?.prebakeNote ? <Text className="muted">{home.prebakeNote}</Text> : null}
      {home?.guidance ? <Text className="muted">{home.guidance}</Text> : null}
      <View className="index-row">
        {(home?.blocks ?? [
          { id: "seasonal", title: "应季鲜豆" },
          { id: "roast", title: "自家烘焙" },
          { id: "lot", title: "小批次" },
        ]).map((block) => (
          <Text className="index-item" key={block.id}>
            {block.title}
          </Text>
        ))}
      </View>
      {error ? (
        <Text className="error" onClick={() => load()}>
          {error} · 点此重试
        </Text>
      ) : null}
      <Text className="section-label">本季</Text>
      <View className="grid">
        {home?.products.map((product) => (
          <View
            className="tile"
            key={product.productId}
            onClick={() => Taro.navigateTo({ url: `/pages/product/index?id=${product.productId}` })}
          >
            <PhotoFrame />
            <Text className="tile-name">{product.name}</Text>
            {product.nameEn ? <Text className="tile-meta">{product.nameEn}</Text> : null}
            {product.bakeLevel ? <Text className="tile-meta">{product.bakeLevel}</Text> : null}
            <ServerPrice text={product.priceFromText} />
          </View>
        ))}
      </View>
    </View>
  );
}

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

  useDidShow(() => load());

  const products = home?.products ?? [];
  return (
    <View className="page home-page">
      <View className="home-topline">
        <DemoBadge label="SPECIALTY COFFEE · SMALL BATCH" />
        <Text className="cart-link" onClick={() => Taro.navigateTo({ url: "/pages/cart/index" })}>购物袋 ↗</Text>
      </View>
      <View className="brand-lockup">
        <Text className="brand-en">THREE BROTHERS COFFEE</Text>
        <Text className="wordmark">三兄弟咖啡</Text>
        <Text className="brand-rule">从一颗生豆，到一杯好咖啡。</Text>
      </View>

      <PhotoFrame tall tone="origin" title="寻找每一季的好风味" subtitle="SELECTED ORIGINS · FRESH ROAST" />
      <View className="hero-copy">
        <Text className="hero-kicker">OUR ROASTING PHILOSOPHY</Text>
        <Text className="hero-title">{home?.story || "认真挑选产地，以小批次烘焙，呈现咖啡本来的风味。"}</Text>
        {home?.prebakeNote ? <Text className="hero-note">{home.prebakeNote}</Text> : null}
      </View>

      <View className="section-head">
        <View>
          <Text className="section-eyebrow">THE SEASONAL SELECTION</Text>
          <Text className="section-title">本季咖啡</Text>
        </View>
        <Text className="text-link" onClick={() => Taro.switchTab({ url: "/pages/catalog/index" })}>全部商品 ↗</Text>
      </View>
      {error ? <Text className="error" onClick={load}>{error} · 点击重试</Text> : null}
      {products.length === 0 && !error ? <Text className="muted">正在准备本季豆单…</Text> : null}
      <View className="product-list">
        {products.map((product, index) => (
          <View
            className="product-row"
            key={product.productId}
            onClick={() => Taro.navigateTo({ url: `/pages/product/index?id=${product.productId}` })}
          >
            <View className={`product-art product-art-${index % 3}`}>
              <Text className="product-art-mark">TB</Text>
              <Text className="product-art-caption">SMALL BATCH ROAST</Text>
            </View>
            <View className="product-copy">
              <Text className="product-number">0{index + 1} / SEASONAL</Text>
              <Text className="product-name">{product.name}</Text>
              {product.nameEn ? <Text className="product-en">{product.nameEn}</Text> : null}
              {product.bakeLevel ? <Text className="product-meta">{product.bakeLevel}</Text> : null}
              <ServerPrice text={product.priceFromText} />
            </View>
            <Text className="product-arrow">↗</Text>
          </View>
        ))}
      </View>

      <View className="trace-intro">
        <Text className="trace-eyebrow">BEAN JOURNEY</Text>
        <Text className="trace-title">每一批豆子，</Text>
        <Text className="trace-title">都有自己的旅程。</Text>
        <Text className="trace-body">从产地、处理、运输，到烘焙、杯测与包装。我们正在建立逐批记录的咖啡档案，已核实的节点才会向你展示。</Text>
        <View className="trace-steps">
          {["产地与采收", "国际运输", "烘焙与杯测", "新鲜包装"].map((label, index) => (
            <View className="trace-step" key={label}>
              <Text className="trace-step-no">0{index + 1}</Text>
              <Text className="trace-step-label">{label}</Text>
            </View>
          ))}
        </View>
        <Text className="trace-action" onClick={() => Taro.navigateTo({ url: "/pages/trace/index" })}>扫码查看咖啡档案 <Text>↗</Text></Text>
      </View>
      <View className="home-footer">
        <Text className="footer-wordmark">THREE BROTHERS</Text>
        <Text className="muted">精选生豆 · 小批次烘焙 · 如实记录</Text>
      </View>
    </View>
  );
}

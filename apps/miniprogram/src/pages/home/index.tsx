import { Button, Image, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useRef, useState } from "react";
import { openShelf, ShelfTile } from "../../components/ui";
import { presentShelf, type ShelfQuery, type ShelfRow } from "../../domain/brand-shelf";
import { loadSession } from "../../services/session";
import { api, type CatalogItem, type HomeContent } from "../../services/api";

export default function HomePage() {
  const [rows, setRows] = useState<ShelfRow[]>(() => presentShelf([], loadSession()?.account ?? null));
  const [story, setStory] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const request = useRef(0);
  function load() {
    const id = ++request.current;
    setLoading(true);
    setRows(presentShelf([], loadSession()?.account ?? null));
    setError("");
    void Promise.allSettled([
      api<HomeContent>("/api/mp/v1/content/home", { auth: false }),
      api<{ items: CatalogItem[] }>("/api/mp/v1/catalog/products?limit=50", { auth: false }),
    ]).then(([home, catalog]) => {
      if (id !== request.current) return;
      setStory(home.status === "fulfilled" ? home.value.story || "" : "");
      if (catalog.status === "fulfilled") {
        setRows(presentShelf(catalog.value.items, loadSession()?.account ?? null));
        setError("");
      } else {
        setRows(presentShelf([], loadSession()?.account ?? null));
        const message = catalog.reason instanceof Error ? catalog.reason.message : "在售目录暂时无法读取";
        setError(message);
      }
      setLoading(false);
    });
  }

  useDidShow(() => load());

  function openCatalog(intent: Pick<ShelfQuery, "kind" | "offer" | "group">) {
    Taro.setStorageSync("mp-catalog-intent-v1", JSON.stringify(intent));
    void Taro.switchTab({ url: "/pages/catalog/index" });
  }

  const selling = loading || error ? [] : rows.filter((row) => (row.offer === "sellable" || row.offer === "server_extra") && row.availability === "in_stock" && !row.hidePrice && !row.purchaseBlock);
  const seasonal = ["ethiopia_sidama", "rock_blend_1"].flatMap(id => rows.filter(row => row.id === id));
  return (
    <View className="page home-page">
      <View className="home-topline">
        <View className="brand-sign"><Image className="studio-mark" mode="aspectFill" src="/assets/mp/studio-mark.jpg" /><Text className="home-brand">三兄弟咖啡</Text></View>
        <Button className="home-bag" onClick={() => Taro.navigateTo({ url: "/pages/cart/index" })}>购物袋</Button>
      </View>
      <View className="editorial-hero">
        <View className="editorial-image">
          <Image className="editorial-photo" src="/assets/mp/studio-editorial.webp" mode="aspectFill" />
          <Text className="editorial-caption">工作室概念图</Text>
        </View>
        <View className="editorial-copy">
          <Text className="editorial-title">从一颗豆，{ "\n" }到一杯好咖啡。</Text>
          <Text className="editorial-body">小批次烘焙，认真对待每一份风味。</Text>
          <Button className="editorial-action" onClick={() => openCatalog({ kind: "all", offer: "all", group: "" })}><Text>探索本季豆单</Text><Text>→</Text></Button>
        </View>
      </View>
      <View className="collection-heading">
        <Text className="collection-title">本季咖啡</Text>
        <Button className="collection-link" onClick={() => openCatalog({ kind: "all", offer: "all", group: "" })}>查看豆单 →</Button>
      </View>
      <View className="tile-grid">
        {seasonal.map(row => <ShelfTile key={row.id} row={row} unverified={!!error || loading} onClick={() => Taro.navigateTo({ url: openShelf(row) })} />)}
      </View>
      {selling.length ? <View className="collection-heading">
        <Text className="collection-title">在售咖啡</Text>
        <Button className="collection-link" onClick={() => openCatalog({ kind: "all", offer: "sellable", group: "" })}>查看在售</Button>
      </View> : null}
      {loading ? <Text className="muted">正在读取店铺目录…</Text> : null}
      {error ? <Text className="error" onClick={load}>暂时查不到实时库存，当前仅展示豆单。点击重试。</Text> : null}
      {!loading && !error && selling.length === 0 ? <Text className="muted">本季咖啡暂未开放下单。</Text> : null}
      <View className="tile-grid">
        {selling.map(row => <ShelfTile key={row.id} row={row} unverified={!!error || loading} onClick={() => Taro.navigateTo({ url: openShelf(row) })} />)}
      </View>
      <View className="season-index">
        <Button onClick={() => openCatalog({ kind: "single", offer: "all", group: "" })}>单品</Button>
        <Button onClick={() => openCatalog({ kind: "blend", offer: "all", group: "" })}>拼配</Button>
        <Button onClick={() => openCatalog({ kind: "blind_box", offer: "all", group: "" })}>盲盒</Button>
      </View>

      {story ? <View className="home-story"><Text className="collection-title">关于烘焙</Text><Text className="muted">{story}</Text></View> : null}
      <View className="menu-row" onClick={() => openCatalog({ kind: "all", offer: "all", group: "floral" })}>
        <Text className="line-name">风味探索</Text>
        <Text className="chev">›</Text>
      </View>
      <View className="menu-row" onClick={() => Taro.navigateTo({ url: "/pages/roast-note/index" })}>
        <Text className="line-name">烘焙理念</Text>
        <Text className="chev">›</Text>
      </View>

      <View className="menu-row" onClick={() => Taro.navigateTo({ url: "/pages/trace/index" })}>
        <View>
          <Text className="line-name">扫码看这一袋</Text>
          <Text className="muted">查看已发布的批次记录。</Text>
        </View>
        <Text className="chev">›</Text>
      </View>
      <View className="menu-row" onClick={() => Taro.navigateTo({ url: "/pages/service/index?topic=b2b" })}>
        <View>
          <Text className="line-name">批发与定制</Text>
          <Text className="muted">了解合作与定制服务。</Text>
        </View>
        <Text className="chev">›</Text>
      </View>
    </View>
  );
}

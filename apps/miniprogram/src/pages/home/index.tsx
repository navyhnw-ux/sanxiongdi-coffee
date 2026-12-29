import { Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useState } from "react";
import { openShelf, ShelfLine } from "../../components/ui";
import { confirmedCatalogGap, presentShelf, type ShelfQuery, type ShelfRow } from "../../domain/brand-shelf";
import { loadSession } from "../../services/session";
import { api, type CatalogItem, type HomeContent } from "../../services/api";

export default function HomePage() {
  const [rows, setRows] = useState<ShelfRow[]>(() => presentShelf([]));
  const [story, setStory] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  function load() {
    setLoading(true);
    setError("");
    void Promise.allSettled([
      api<HomeContent>("/api/mp/v1/content/home", { auth: false }),
      api<{ items: CatalogItem[] }>("/api/mp/v1/catalog/products?limit=50", { auth: false }),
    ]).then(([home, catalog]) => {
      if (home.status === "fulfilled") setStory(home.value.story || "");
      if (catalog.status === "fulfilled") {
        setRows(presentShelf(catalog.value.items, loadSession()?.account ?? null));
        setError("");
      } else {
        setRows(presentShelf([]));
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

  const selling = rows.filter((row) => (row.offer === "sellable" || row.offer === "server_extra") && row.availability === "in_stock" && !row.hidePrice);
  const seasonal = rows.filter((row) => row.id === "ethiopia_sidama" || row.id === "ethiopia_yirgacheffe");
  const gap = confirmedCatalogGap();

  return (
    <View className="page home-page">
      <View className="home-topline">
        <Text className="eyebrow">THREE BROTHERS</Text>
        <Text className="cart-link" onClick={() => Taro.navigateTo({ url: "/pages/cart/index" })}>购物袋</Text>
      </View>
      <View className="brand-lockup">
        <Text className="wordmark">三兄弟咖啡</Text>
        <Text className="brand-rule">小批次烘焙，按批次追溯。</Text>
      </View>

      <Text className="hero-title">{story || "关于咖啡，我们始终保持探索。"}</Text>
      <Text className="hero-note">{gap.blends} 支拼配、{gap.singles} 支单品，另有 {gap.blindBoxes} 个盲盒。可售规格和价格以结算时为准。</Text>

      <View className="shop-actions">
        <Text className="btn" onClick={() => openCatalog({ kind: "all", offer: "all", group: "" })}>浏览本季豆单</Text>
        <Text className="btn-secondary" onClick={() => Taro.navigateTo({url:"/pages/trace/index"})}>批次溯源</Text>
      </View>
      <Text className="section-title">在售咖啡</Text>
      {loading ? <Text className="muted">正在读取店铺目录…</Text> : null}
      {error ? <Text className="error" onClick={load}>{error}。点击重试。</Text> : null}
      {!loading && !error && selling.length === 0 ? (
        <Text className="muted">当前没有可下单的规格。官方菜单里的豆子会标成未开售，不能加入购物袋。</Text>
      ) : null}
      {selling.map((row) => (
        <ShelfLine key={row.id} row={row} onClick={() => Taro.navigateTo({ url: openShelf(row) })} />
      ))}

      <Text className="section-title">应季菜单</Text>
      {seasonal.map((row) => (
        <ShelfLine key={row.id} row={row} onClick={() => Taro.navigateTo({ url: openShelf(row) })} />
      ))}
      <Text className="text-link" onClick={() => openCatalog({ kind: "all", offer: "all", group: "" })}>看全部豆单</Text>
      <View className="menu-row" onClick={() => openCatalog({ kind: "single", offer: "all", group: "" })}>
        <Text className="line-name">精品单品</Text>
        <Text className="chev">›</Text>
      </View>
      <View className="menu-row" onClick={() => openCatalog({ kind: "blend", offer: "all", group: "" })}>
        <Text className="line-name">经典拼配</Text>
        <Text className="chev">›</Text>
      </View>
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
          <Text className="muted">只显示已发布记录。没有的环节写暂无记录。</Text>
        </View>
        <Text className="chev">›</Text>
      </View>
      <View className="menu-row" onClick={() => Taro.navigateTo({ url: "/pages/service/index?topic=b2b" })}>
        <View>
          <Text className="line-name">批发与定制</Text>
          <Text className="muted">只接受咨询。不展示配方，也不能在这里提交申请。</Text>
        </View>
        <Text className="chev">›</Text>
      </View>
    </View>
  );
}
